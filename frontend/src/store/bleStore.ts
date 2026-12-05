import { create } from 'zustand';
import { api, errorMessage, scanDevices } from '../api/client';
import type { BleDevice, BleStatus, StagedBleItem } from '../api/types';
import { useUiStore } from './uiStore';

export const MOCK_DEVICE: BleDevice = { id: 'mock-pi0', name: 'Mock device · Offline rehearsal', is_mock: true };

interface ChatLine {
  from: 'you' | 'agent' | 'note';
  text: string;
}

interface BleState {
  status: BleStatus | null;
  devices: BleDevice[];
  deviceId: string;
  scanning: boolean;
  busy: boolean;
  mirror: boolean;
  log: string[];
  chat: ChatLine[];
  staged: StagedBleItem[];

  refresh: () => Promise<void>;
  refreshStaged: () => Promise<void>;
  approveStaged: (itemId: string) => Promise<void>;
  rejectStaged: (itemId: string) => Promise<void>;
  scan: (demoMode?: boolean) => Promise<void>;
  clearDemoDevices: () => void;
  setDeviceId: (id: string) => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  run: (profileId: string, movementId: string) => Promise<void>;
  stop: () => Promise<void>;
  setMirror: (on: boolean) => void;
  sendMirror: (moves: Record<string, number>) => Promise<void>;
  saveAction: (b: { action_name: string; profile_id: string; movement_id: string; overwrite: boolean }) => Promise<boolean>;
  sendChat: (text: string) => Promise<void>;
}

const toastErr = (e: unknown) => useUiStore.getState().toast(errorMessage(e), 'error');

export const useBleStore = create<BleState>((set, get) => {
  const apply = (status: BleStatus) =>
    set((s) => {
      const fresh = status.logs?.filter((l) => !s.log.includes(l)) ?? [];
      const lost = status.execution_status === 'unknown_link_lost';
      return {
        status,
        ...(lost ? { mirror: false } : {}),
        log: [...s.log, ...fresh].slice(-200),
      };
    });
  const note = (line: string) => set((s) => ({ log: [...s.log, line].slice(-200) }));

  return {
    status: null,
    devices: [MOCK_DEVICE],
    deviceId: MOCK_DEVICE.id,
    scanning: false,
    busy: false,
    mirror: false,
    log: ['Select a passing stock Pi0 simulation to begin.'],
    chat: [],
    staged: [],

    refresh: async () => {
      try {
        apply(await api.bleStatus());
      } catch {
        /* server offline */
      }
      if (useUiStore.getState().rightOpen && (typeof document === 'undefined' || !document.hidden)) {
        await get().refreshStaged();
      }
    },

    refreshStaged: async () => {
      try {
        const res = await api.bleStaged();
        set({ staged: res.items ?? [] });
      } catch {
        /* server offline or endpoint unavailable */
      }
    },

    approveStaged: async (itemId) => {
      set({ busy: true });
      try {
        apply(await api.bleStagedApprove(itemId));
        useUiStore.getState().toast('Approved staged MCP command.', 'success');
      } catch (e) {
        toastErr(e);
        note(`Staged approval failed — ${errorMessage(e)}`);
      } finally {
        set({ busy: false });
        await get().refreshStaged();
      }
    },

    rejectStaged: async (itemId) => {
      set({ busy: true });
      try {
        await api.bleStagedReject(itemId);
        note(`Rejected staged MCP request ${itemId}.`);
        useUiStore.getState().toast('Rejected staged MCP command.', 'info');
      } catch (e) {
        toastErr(e);
      } finally {
        set({ busy: false });
        await get().refreshStaged();
      }
    },

    scan: async (demoMode = false) => {
      set({ scanning: true });
      note('Scanning for NinjaRobot devices…');
      try {
        const found = scanDevices(await api.bleScan(demoMode));
        const devices = found.some((d) => d.id === MOCK_DEVICE.id) ? found : [MOCK_DEVICE, ...found];
        set({ devices });
        note(`Found ${devices.length - 1} Bluetooth device(s) plus the offline rehearsal device.`);
      } catch (e) {
        note(`Scan failed — ${errorMessage(e)}`);
      } finally {
        set({ scanning: false });
      }
    },

    clearDemoDevices: () =>
      set((s) => ({
        devices: s.devices.filter((d) => d.id !== 'demo-ninja-spider'),
        deviceId: s.deviceId === 'demo-ninja-spider' ? MOCK_DEVICE.id : s.deviceId,
      })),

    setDeviceId: (deviceId) => set({ deviceId }),

    connect: async () => {
      set({ busy: true });
      try {
        apply(await api.bleConnect(get().deviceId));
      } catch (e) {
        toastErr(e);
        note(`Connect failed — ${errorMessage(e)}`);
      } finally {
        set({ busy: false });
      }
    },

    disconnect: async () => {
      set({ busy: true, mirror: false });
      try {
        apply(await api.bleDisconnect());
      } catch (e) {
        toastErr(e);
      } finally {
        set({ busy: false });
      }
    },

    run: async (profileId, movementId) => {
      set({ busy: true });
      try {
        apply(await api.bleRun(profileId, movementId));
      } catch (e) {
        toastErr(e);
        note(`Run blocked — ${errorMessage(e)}`);
      } finally {
        set({ busy: false });
      }
    },

    stop: async () => {
      note('Stop sent.');
      try {
        apply(await api.bleStop());
      } catch (e) {
        note(`Stop could not reach the server — ${errorMessage(e)}. Switch the robot off by hand.`);
      }
    },

    setMirror: (mirror) => set({ mirror }),

    sendMirror: async (moves) => {
      const st = get().status;
      if (!get().mirror || !st?.connected || st.execution_status === 'unknown_link_lost') return;
      try {
        apply(await api.bleMirror(moves));
      } catch (e) {
        note(`Mirror failed — ${errorMessage(e)}`);
      }
    },

    saveAction: async (b) => {
      set({ busy: true });
      try {
        apply(await api.bleSaveAction(b));
        useUiStore.getState().toast(`NinjaAgent learned “${b.action_name}”.`, 'success');
        return true;
      } catch (e) {
        toastErr(e);
        return false;
      } finally {
        set({ busy: false });
      }
    },

    sendChat: async (text) => {
      set((s) => ({ chat: [...s.chat, { from: 'you', text }] }));
      try {
        const r = await api.bleChat(text);
        set((s) => ({
          chat: [...s.chat, { from: 'agent', text: r.reply }, ...(r.stock_pi0_note ? [{ from: 'note' as const, text: r.stock_pi0_note }] : [])],
        }));
      } catch (e) {
        set((s) => ({ chat: [...s.chat, { from: 'note', text: errorMessage(e) }] }));
      }
    },
  };
});

/** True while a robot (real or mock) is executing. */
export const isExecuting = (s: BleStatus | null) => !!s && /run|exec|busy|sync/i.test(s.execution_status ?? '');
