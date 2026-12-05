import { useEffect } from 'react';
import { api } from '../api/client';
import type { SimStatusSnapshot } from '../api/types';
import { useBleStore } from '../store/bleStore';
import { useLabStore } from '../store/labStore';
import { useUiStore } from '../store/uiStore';

/**
 * Connects to `WS /ws/sim` with exponential backoff and hydrates initial health,
 * presets, and BLE status on mount.
 */
export function useSimSocket() {
  useEffect(() => {
    let alive = true;
    let ws: WebSocket | null = null;
    let timer: number | null = null;
    let delay = 500;

    const bootstrap = async () => {
      try {
        const h = await api.health();
        if (!alive) return;
        useUiStore.getState().setServer({ online: true, version: h.version, mujoco: h.mujoco_version });
        if (h.project_name) useUiStore.getState().setProjectName(h.project_name);
        await useLabStore.getState().loadPresets();
        await useBleStore.getState().refresh();
      } catch {
        if (!alive) return;
        useUiStore.getState().setServer({ online: false, version: null, mujoco: null });
      }
    };

    const connect = () => {
      if (!alive || typeof WebSocket === 'undefined') return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/sim`;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      ws.onopen = () => {
        delay = 500;
        useLabStore.getState().setWsConnected(true);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as SimStatusSnapshot;
          if (msg && (msg.type === 'sim_snapshot' || 'sim_time_s' in msg)) {
            useLabStore.getState().setSnapshot(msg);
          }
        } catch {
          /* ignore non-JSON frames */
        }
      };
      ws.onclose = () => {
        useLabStore.getState().setWsConnected(false);
        if (!alive) return;
        timer = window.setTimeout(connect, delay);
        delay = Math.min(delay * 2, 8000);
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    void bootstrap();
    connect();
    let prevRightOpen = useUiStore.getState().rightOpen;
    const unsubRight = useUiStore.subscribe((state) => {
      if (state.rightOpen && !prevRightOpen && state.server.online && !document.hidden) {
        void useBleStore.getState().refreshStaged();
      }
      prevRightOpen = state.rightOpen;
    });
    const stagedPoll = window.setInterval(() => {
      const ui = useUiStore.getState();
      if (alive && ui.server.online && ui.rightOpen && !document.hidden) {
        void useBleStore.getState().refreshStaged();
      }
    }, 5000);

    return () => {
      alive = false;
      unsubRight();
      window.clearInterval(stagedPoll);
      if (timer !== null) window.clearTimeout(timer);
      ws?.close();
    };
  }, []);
}
