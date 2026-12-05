import { create } from 'zustand';
import { api, errorMessage } from '../api/client';
import type {
  GpioHeader,
  Movement,
  MovementRef,
  ProfileSummary,
  RobotAssembly,
  SimAction,
  SimMode,
  SimStatusSnapshot,
} from '../api/types';
import { PI0_SERVO_GPIOS } from '../lib/assembly';
import { useUiStore } from './uiStore';

const MAX_LOG = 200;

interface LabState {
  profiles: ProfileSummary[];
  gpioAllowlist: readonly GpioHeader[];
  profileId: string;
  /** Read-only assembly of the active preset (null for `custom_assembly` → builder assembly is shown). */
  presetAssembly: RobotAssembly | null;
  movements: MovementRef[];
  movementId: string | null;
  /** Movement loaded in the keyframe editor / exporter. */
  movement: Movement | null;
  simMode: SimMode;
  snapshot: SimStatusSnapshot | null;
  wsConnected: boolean;
  simLog: string[];
  /** Local pose targets (GPIO → deg) used for offline preview and Live Pose Mirror. */
  previewTargets: Record<string, number>;
  busy: boolean;

  loadPresets: () => Promise<void>;
  selectProfile: (id: string, preferredMovementId?: string | null, opts?: { syncProjectName?: boolean }) => Promise<void>;
  selectMovement: (id: string | null) => void;
  openMovement: (id: string) => Promise<boolean>;
  setMovement: (m: Movement | null) => void;
  saveMovement: (m: Movement) => Promise<Movement | null>;
  setSimMode: (m: SimMode) => void;
  control: (a: SimAction) => Promise<void>;
  preview: (targets: Record<string, number>) => Promise<void>;
  setSnapshot: (s: SimStatusSnapshot) => void;
  setWsConnected: (c: boolean) => void;
  log: (line: string) => void;
  registerCustomProfile: (p: ProfileSummary) => void;
  removeProfile: (id: string) => void;
}

const fail = (e: unknown) => useUiStore.getState().toast(errorMessage(e), 'error');

export const useLabStore = create<LabState>((set, get) => ({
  profiles: [],
  gpioAllowlist: PI0_SERVO_GPIOS,
  profileId: 'pi0_spider',
  presetAssembly: null,
  movements: [],
  movementId: null,
  movement: null,
  simMode: 'pose_preview',
  snapshot: null,
  wsConnected: false,
  simLog: ['Pose preview · Ready to run'],
  previewTargets: {},
  busy: false,

  log: (line) => set((s) => ({ simLog: [...s.simLog, line].slice(-MAX_LOG) })),

  loadPresets: async () => {
    try {
      const r = await api.presets();
      set({ profiles: r.profiles, gpioAllowlist: r.servo_gpio_allowlist?.length ? r.servo_gpio_allowlist : PI0_SERVO_GPIOS });
      const first = r.profiles.find((p) => p.id === get().profileId) ?? r.profiles[0];
      if (first) await get().selectProfile(first.id, undefined, { syncProjectName: false });
    } catch (e) {
      get().log(`Presets unavailable — ${errorMessage(e)}`);
    }
  },

  selectProfile: async (id, preferredMovementId, opts) => {
    const syncProjectName = opts?.syncProjectName ?? true;
    set({ profileId: id, movementId: null, movement: null });
    const summary = get().profiles.find((p) => p.id === id);
    if (summary) {
      set({ movements: summary.builtin_movements });
      if (syncProjectName && summary.name) {
        useUiStore.getState().setProjectName(summary.name);
      }
    }
    try {
      if (id !== 'custom_assembly' && id !== 'demo_pi0_spider') {
        const d = await api.preset(id);
        set({ presetAssembly: d.assembly, movements: d.movements });
        if (syncProjectName && d.profile?.name) {
          useUiStore.getState().setProjectName(d.profile.name);
        }
      } else {
        set({ presetAssembly: null });
        const r = await api.movements(id);
        set({ movements: r.movements });
      }
      const moves = get().movements;
      const firstMove =
        preferredMovementId && moves.some((m) => m.id === preferredMovementId)
          ? preferredMovementId
          : (moves[0]?.id ?? null);
      set({ movementId: firstMove });
      const snap = await api.simLoad(id, firstMove);
      get().setSnapshot(snap);
    } catch (e) {
      get().log(`Profile ${id}: ${errorMessage(e)}`);
    }
  },

  selectMovement: (id) => {
    set({ movementId: id });
    if (!id) return;
    api
      .simLoad(get().profileId, id)
      .then((s) => get().setSnapshot(s))
      .catch((e) => get().log(errorMessage(e)));
  },

  openMovement: async (id) => {
    set({ busy: true });
    try {
      const m = await api.movement(id, get().profileId);
      set({ movement: m, movementId: m.id });
      if (!get().movements.some((x) => x.id === m.id)) {
        set((s) => ({ movements: [...s.movements, { id: m.id, label: m.label, step_count: m.steps.length, origin: 'custom' }] }));
      }
      const snap = await api.simLoad(get().profileId, m.id);
      get().setSnapshot(snap);
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      set({ busy: false });
    }
  },

  setMovement: (movement) => set({ movement }),

  saveMovement: async (m) => {
    set({ busy: true });
    try {
      const { duration_ms: _d, evidence: _e, status: _st, ...body } = m;
      const saved = await api.saveMovement(body);
      set((s) => ({
        movement: saved,
        movementId: saved.id,
        movements: s.movements.some((x) => x.id === saved.id)
          ? s.movements.map((x) => (x.id === saved.id ? { ...x, label: saved.label, step_count: saved.steps.length, evidence: saved.evidence } : x))
          : [...s.movements, { id: saved.id, label: saved.label, step_count: saved.steps.length, origin: 'custom', evidence: saved.evidence }],
      }));
      if (saved.status) {
        get().setSnapshot(saved.status);
      } else {
        try {
          const snap = await api.simLoad(saved.profile_id || get().profileId, saved.id);
          get().setSnapshot(snap);
        } catch (loadErr) {
          get().log(`Reload after save failed — ${errorMessage(loadErr)}`);
        }
      }
      useUiStore.getState().toast(`Saved movement “${saved.label}”.`, 'success');
      return saved;
    } catch (e) {
      fail(e);
      return null;
    } finally {
      set({ busy: false });
    }
  },

  setSimMode: (simMode) => set({ simMode }),

  control: async (action) => {
    try {
      const snap = await api.simControl(action, get().simMode);
      get().setSnapshot(snap);
    } catch (e) {
      get().log(`${action} failed — ${errorMessage(e)}`);
      fail(e);
    }
  },

  preview: async (targets) => {
    set({ previewTargets: targets });
    try {
      const snap = await api.simPreview(targets);
      get().setSnapshot(snap);
    } catch {
      /* offline: local preview still animates servo horns */
    }
  },

  setSnapshot: (snapshot) =>
    set((s) => {
      const fresh = snapshot.logs?.filter((l) => !s.simLog.includes(l)) ?? [];
      return { snapshot, simLog: fresh.length ? [...s.simLog, ...fresh].slice(-MAX_LOG) : s.simLog };
    }),

  setWsConnected: (wsConnected) => set({ wsConnected }),

  registerCustomProfile: (p) =>
    set((s) => ({
      profiles: s.profiles.some((x) => x.id === p.id) ? s.profiles.map((x) => (x.id === p.id ? p : x)) : [...s.profiles, p],
    })),

  removeProfile: (id) =>
    set((s) => ({
      profiles: s.profiles.filter((x) => x.id !== id),
    })),
}));
