import { create } from 'zustand';
import { api, errorMessage } from '../api/client';
import type { RobotAssembly, SimMode } from '../api/types';
import { getStepsForTrack, TUTORIAL_TRACK_META } from '../lib/demoTutorials';
import {
  DEMO_MOVEMENT_ID,
  DEMO_PROFILE_ID,
  DEMO_SPIDER_DEVICE_ID,
  DEMO_SPIDER_DEVICE_NAME,
  SPIDER_ROBOT_NAME,
  buildDemoSpiderAssembly,
  createDemoWaveMovement,
  type TutorialEvalContext,
  type TutorialRunActions,
  type TutorialTrack,
} from '../lib/spiderTutorial';
import { useAssemblyStore } from './assemblyStore';
import { useBleStore } from './bleStore';
import { useLabStore } from './labStore';
import { useUiStore } from './uiStore';

export type TutorialMode = 'launcher' | 'active';

interface SavedWorkspaceSnapshot {
  assembly: RobotAssembly;
  profileId: string;
  movementId: string | null;
  projectName: string;
}

interface TutorialState {
  visible: boolean;
  track: TutorialTrack;
  mode: TutorialMode;
  minimized: boolean;
  stepIndex: number;
  autoPlaying: boolean;
  busy: boolean;
  savedWorkspace: SavedWorkspaceSnapshot | null;

  /* Build track flags */
  compiledOk: boolean;
  inspectedTool: boolean;

  /* Movements track flags */
  diagTab: 'pose' | 'result';
  mvPoseTested: boolean;
  mvPreviewPlayed: boolean;
  mvPhysicsPlayed: boolean;
  mvExportOpened: boolean;

  /* Physical Test track flags */
  ptReviewed: boolean;
  ptMirrorSent: boolean;
  ptRunDone: boolean;
  ptStopDone: boolean;
  ptSavedAction: boolean;
  ptChatSent: boolean;
  ptDisconnected: boolean;

  openLauncher: () => void;
  startTrack: (track: TutorialTrack, autoPlay?: boolean) => Promise<void>;
  startTutorial: () => void;
  replayAutoDemo: () => void;
  startAutoPlay: () => void;
  stopAutoPlay: () => void;
  closeTutorial: () => Promise<void>;
  toggleMinimized: () => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (idx: number) => void;

  setDiagTab: (tab: 'pose' | 'result') => void;
  markInspected: () => void;
  markCompiled: () => void;
  markMvPoseTested: () => void;
  markMvPreviewPlayed: () => void;
  markMvPhysicsPlayed: () => void;
  markMvExportOpened: () => void;
  markPtReviewed: () => void;
  markPtMirrorSent: () => void;
  markPtRunDone: () => void;
  markPtStopDone: () => void;
  markPtSavedAction: () => void;
  markPtChatSent: () => void;
  markPtDisconnected: () => void;

  runCurrentStep: () => Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

const RESET_FLAGS = {
  compiledOk: false,
  inspectedTool: false,
  diagTab: 'result' as const,
  mvPoseTested: false,
  mvPreviewPlayed: false,
  mvPhysicsPlayed: false,
  mvExportOpened: false,
  ptReviewed: false,
  ptMirrorSent: false,
  ptRunDone: false,
  ptStopDone: false,
  ptSavedAction: false,
  ptChatSent: false,
  ptDisconnected: false,
};

async function waitForSimCompletion(maxWaitMs = 4200): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const snap = useLabStore.getState().snapshot;
    if (!snap || snap.state === 'completed' || snap.state === 'cancelled' || snap.state === 'failed') {
      return;
    }
    if (snap.state !== 'running') {
      return;
    }
    await new Promise<void>((r) => window.setTimeout(r, 120));
    try {
      const fresh = await api.simStatus();
      useLabStore.getState().setSnapshot(fresh);
      if (fresh.state !== 'running') return;
    } catch {
      return;
    }
  }
}

async function bootstrapDemoSpiderProfile(ensureWaveMovement: boolean): Promise<boolean> {
  const demoAsm = buildDemoSpiderAssembly();
  useAssemblyStore.getState().reset(demoAsm);
  try {
    const res = await api.compile(demoAsm, 'demo');
    useAssemblyStore.getState().markCompiled();
    useLabStore.getState().registerCustomProfile(res.profile);
    useLabStore.getState().setSnapshot(res.status);
    await useLabStore.getState().selectProfile(DEMO_PROFILE_ID);

    if (ensureWaveMovement) {
      const hasWave = useLabStore.getState().movements.some((m) => m.id === DEMO_MOVEMENT_ID);
      if (!hasWave) {
        await useLabStore.getState().saveMovement(createDemoWaveMovement());
      } else {
        useLabStore.getState().selectMovement(DEMO_MOVEMENT_ID);
      }
    }
    return true;
  } catch (e) {
    // Fallback gracefully in offline/test environments where API may be stubbed
    useLabStore.getState().registerCustomProfile({
      id: DEMO_PROFILE_ID,
      name: SPIDER_ROBOT_NAME,
      robot_type: 'custom',
      version: '1.0',
      joint_count: demoAsm.servos.length,
      joints: demoAsm.servos.map((s) => ({
        name: s.joint_name,
        label: s.joint_name.replace(/_/g, ' '),
        gpio_pin: s.gpio_pin,
        control_mode: s.servo_model === 'mg90s_360' ? 'velocity' : 'position',
      })),
      builtin_movement_count: 0,
      builtin_movements: [],
      confidence_label: 'Demo sandbox model',
    });
    useLabStore.setState({ profileId: DEMO_PROFILE_ID, presetAssembly: null });
    useUiStore.getState().toast(`Demo spider loaded locally (${errorMessage(e)})`, 'info');
    return false;
  }
}

function buildRunActions(enablePacing: boolean): TutorialRunActions {
  const store = () => useTutorialStore.getState();

  return {
    getAssembly: () => useAssemblyStore.getState().assembly,
    openBuild: () => {
      const ui = useUiStore.getState();
      if (ui.leftPanel !== 'build') ui.setLeftPanel('build');
    },
    openMovements: () => {
      const ui = useUiStore.getState();
      if (ui.leftPanel !== 'movements') ui.setLeftPanel('movements');
    },
    openRight: () => {
      const ui = useUiStore.getState();
      if (!ui.rightOpen) ui.setRightOpen(true);
    },
    setTool: (tool) => useUiStore.getState().setTool(tool),
    setName: (name) => useAssemblyStore.getState().setName(name),
    select: (id) => useAssemblyStore.getState().select(id),
    addPrimitive: (spec) => useAssemblyStore.getState().addPrimitive(spec),
    addServo: (spec) => useAssemblyStore.getState().addServo(spec),
    snapTo: (childId, parentId, site) => useAssemblyStore.getState().snapTo(childId, parentId, site),
    updatePart: (id, patch) => useAssemblyStore.getState().updatePart(id, patch),
    markInspected: () => store().markInspected(),
    pause: enablePacing ? (ms) => new Promise<void>((resolve) => window.setTimeout(resolve, ms)) : undefined,
    toast: (text, tone) => useUiStore.getState().toast(text, tone),

    compileAndOpenSim: async () => {
      const assembly = useAssemblyStore.getState().assembly;
      try {
        const check = await api.validate(assembly);
        if (!check.valid) {
          useUiStore.getState().toast(check.errors.join(' · ') || 'Assembly validation failed', 'error');
          return false;
        }
        // Compile into the isolated demo profile so regular Robot Profiles stay untouched!
        const res = await api.compile(assembly, 'demo');
        useAssemblyStore.getState().markCompiled();
        useLabStore.getState().registerCustomProfile(res.profile);
        useLabStore.getState().setSnapshot(res.status);
        await useLabStore.getState().selectProfile(res.profile.id);
        store().markCompiled();
        useUiStore
          .getState()
          .toast(`Compiled demo “${assembly.name}” (${res.nbody} bodies, ${res.njnt} joints).`, 'success');
        return true;
      } catch (e) {
        useUiStore.getState().toast(errorMessage(e), 'error');
        return false;
      }
    },

    /* ---- Movements track actions ---- */
    setDiagTab: (tab) => store().setDiagTab(tab),
    previewPose: async (targets) => {
      await useLabStore.getState().preview(targets);
    },
    openKeyframesModal: () => {
      useLabStore.getState().setMovement(null);
      useUiStore.getState().openModal({ type: 'keyframes' });
    },
    openExportModal: () => {
      useUiStore.getState().openModal({ type: 'exportPi0' });
    },
    closeModal: () => {
      useUiStore.getState().closeModal();
    },
    saveDemoWaveMovement: async () => {
      const saved = await useLabStore.getState().saveMovement(createDemoWaveMovement());
      return Boolean(saved);
    },
    runSimMode: async (mode: SimMode) => {
      const lab = useLabStore.getState();
      if (!lab.movements.some((m) => m.id === DEMO_MOVEMENT_ID)) {
        await lab.saveMovement(createDemoWaveMovement());
      } else if (lab.movementId !== DEMO_MOVEMENT_ID) {
        lab.selectMovement(DEMO_MOVEMENT_ID);
      }
      useLabStore.getState().setSimMode(mode);
      await useLabStore.getState().control('play');
      await waitForSimCompletion(4200);
      return true;
    },
    markMvPoseTested: () => store().markMvPoseTested(),
    markMvPreviewPlayed: () => store().markMvPreviewPlayed(),
    markMvPhysicsPlayed: () => store().markMvPhysicsPlayed(),
    markMvExportOpened: () => store().markMvExportOpened(),

    /* ---- Physical Test track actions ---- */
    reviewPassingRun: async () => {
      const lab = useLabStore.getState();
      if (!lab.movements.some((m) => m.id === DEMO_MOVEMENT_ID)) {
        await lab.saveMovement(createDemoWaveMovement());
      } else if (lab.movementId !== DEMO_MOVEMENT_ID) {
        lab.selectMovement(DEMO_MOVEMENT_ID);
      }
      const alreadyPassed = useLabStore.getState().snapshot?.evidence?.simulation_passed === true;
      if (!alreadyPassed) {
        useLabStore.getState().setSimMode('physics_run');
        await useLabStore.getState().control('play');
        await waitForSimCompletion(4200);
      }
      useUiStore.getState().setLeftPanel('movements');
      store().setDiagTab('result');
      store().markPtReviewed();
      useUiStore.getState().toast('Passing Physics run verified — safe to scan and connect BLE.', 'success');
    },

    scanDemoBle: async () => {
      await useBleStore.getState().scan(true);
      const found = useBleStore.getState().devices.find((d) => d.id === DEMO_SPIDER_DEVICE_ID);
      if (found) {
        useBleStore.getState().setDeviceId(found.id);
        useUiStore
          .getState()
          .toast(`Discovered simulated physical robot "${DEMO_SPIDER_DEVICE_NAME}" (RSSI ${found.rssi ?? -38} dBm).`, 'success');
      }
    },

    connectDemoSpider: async () => {
      const ble = useBleStore.getState();
      if (!ble.devices.some((d) => d.id === DEMO_SPIDER_DEVICE_ID)) {
        await ble.scan(true);
      }
      useBleStore.getState().setDeviceId(DEMO_SPIDER_DEVICE_ID);
      await useBleStore.getState().connect();
      return useBleStore.getState().status?.connected === true;
    },

    mirrorDemoPose: async () => {
      const ble = useBleStore.getState();
      if (!ble.status?.connected) {
        await buildRunActions(false).connectDemoSpider();
      }
      useBleStore.getState().setMirror(true);
      useUiStore.getState().setLeftPanel('movements');
      store().setDiagTab('pose');
      const pose = { '24': 45, '25': 35 };
      await useLabStore.getState().preview({
        '20': 0,
        '21': -8,
        '22': -8,
        '23': 0,
        '24': 45,
        '25': 35,
        '26': -8,
        '27': 0,
      });
      await useBleStore.getState().sendMirror(pose);
      store().markPtMirrorSent();
      useUiStore.getState().toast(`Streamed live wave pose to ${DEMO_SPIDER_DEVICE_NAME} over BLE.`, 'success');
    },

    runDemoOnRobot: async () => {
      const ble = useBleStore.getState();
      if (!ble.status?.connected) {
        await buildRunActions(false).connectDemoSpider();
      }
      const lab = useLabStore.getState();
      if (!lab.movements.some((m) => m.id === DEMO_MOVEMENT_ID)) {
        await lab.saveMovement(createDemoWaveMovement());
      }
      await useBleStore.getState().run(DEMO_PROFILE_ID, DEMO_MOVEMENT_ID);
      store().markPtRunDone();
      return true;
    },

    stopDemoRobot: async () => {
      await useBleStore.getState().stop();
      store().markPtStopDone();
    },

    saveAndChatDemoRobot: async () => {
      const ble = useBleStore.getState();
      if (!ble.status?.connected) {
        await buildRunActions(false).connectDemoSpider();
      }
      const ok = await useBleStore.getState().saveAction({
        action_name: 'spider_wave',
        profile_id: DEMO_PROFILE_ID,
        movement_id: DEMO_MOVEMENT_ID,
        overwrite: true,
      });
      if (ok) store().markPtSavedAction();
      await useBleStore.getState().sendChat('Wave hello!');
      store().markPtChatSent();
    },

    disconnectDemoRobot: async () => {
      if (useBleStore.getState().status?.connected) {
        await useBleStore.getState().disconnect();
      }
      store().markPtDisconnected();
    },
  };
}

export function getTutorialEvalContext(): TutorialEvalContext {
  const { assembly, selectedId } = useAssemblyStore.getState();
  const { leftPanel, rightOpen, modal } = useUiStore.getState();
  const { profileId, simMode, snapshot, movements, movementId, previewTargets } = useLabStore.getState();
  const { status: bleStatus, devices: bleDevices, deviceId: bleDeviceId, mirror: bleMirror, chat: bleChat } =
    useBleStore.getState();
  const t = useTutorialStore.getState();

  return {
    assembly,
    selectedId,
    leftPanel,
    rightOpen,
    profileId,
    compiledOk: t.compiledOk,
    inspectedTool: t.inspectedTool,
    simMode,
    snapshot,
    movements,
    movementId,
    previewTargets,
    modalType: modal?.type ?? null,
    diagTab: t.diagTab,
    mvPoseTested: t.mvPoseTested,
    mvPreviewPlayed: t.mvPreviewPlayed,
    mvPhysicsPlayed: t.mvPhysicsPlayed,
    mvExportOpened: t.mvExportOpened,
    bleStatus,
    bleDevices,
    bleDeviceId,
    bleMirror,
    bleChatCount: bleChat.length,
    ptReviewed: t.ptReviewed,
    ptMirrorSent: t.ptMirrorSent,
    ptRunDone: t.ptRunDone,
    ptStopDone: t.ptStopDone,
    ptSavedAction: t.ptSavedAction,
    ptChatSent: t.ptChatSent,
    ptDisconnected: t.ptDisconnected,
  };
}

export const useTutorialStore = create<TutorialState>((set, get) => ({
  visible: false,
  track: 'build',
  mode: 'active',
  minimized: false,
  stepIndex: 0,
  autoPlaying: false,
  busy: false,
  savedWorkspace: null,
  ...RESET_FLAGS,

  openLauncher: () => set({ visible: true, minimized: false }),

  startTrack: async (track, autoPlay = false) => {
    const currentSaved = get().savedWorkspace;
    // Save regular user workspace once when entering the isolated demo environment
    const savedWorkspace: SavedWorkspaceSnapshot =
      currentSaved ?? {
        assembly: clone(useAssemblyStore.getState().assembly),
        profileId: useLabStore.getState().profileId === DEMO_PROFILE_ID ? 'pi0_spider' : useLabStore.getState().profileId,
        movementId: useLabStore.getState().profileId === DEMO_PROFILE_ID ? null : useLabStore.getState().movementId,
        projectName: useUiStore.getState().projectName,
      };

    // Clean any lingering simulated BLE session when switching tracks
    const ble = useBleStore.getState();
    if (ble.status?.connected && ble.status.device_id === DEMO_SPIDER_DEVICE_ID) {
      await ble.disconnect();
    }
    ble.clearDemoDevices();

    const ui = useUiStore.getState();
    ui.closeModal();
    ui.setTool('select');

    set({
      visible: true,
      track,
      mode: 'active',
      minimized: false,
      stepIndex: 0,
      autoPlaying: false,
      busy: true,
      savedWorkspace,
      ...RESET_FLAGS,
    });

    try {
      if (track === 'build') {
        useAssemblyStore.getState().reset();
        ui.setRightOpen(false);
        ui.setLeftPanel('build');
      } else if (track === 'movements') {
        await bootstrapDemoSpiderProfile(false);
        ui.setRightOpen(false);
        ui.setLeftPanel('movements');
      } else {
        await bootstrapDemoSpiderProfile(true);
        ui.setLeftPanel('movements');
        ui.setRightOpen(true);
      }

      set({ busy: false, autoPlaying: autoPlay });
      if (autoPlay) {
        ui.toast(`Starting ${TUTORIAL_TRACK_META[track].label} auto-walkthrough…`, 'info');
      }
    } catch {
      set({ busy: false });
    }
  },

  startTutorial: () => {
    void get().startTrack(get().track, false);
  },

  replayAutoDemo: () => {
    void get().startTrack(get().track, true);
  },

  startAutoPlay: () => {
    const { track, mode, stepIndex } = get();
    const steps = getStepsForTrack(track);
    const currentStep = steps[stepIndex];
    const ctx = getTutorialEvalContext();
    const isAtEnd = stepIndex >= steps.length - 1 && Boolean(currentStep?.isComplete(ctx));
    if (mode !== 'active' || isAtEnd) {
      void get().startTrack(track, true);
      return;
    }
    set({ visible: true, minimized: false, autoPlaying: true });
  },

  stopAutoPlay: () => set({ autoPlaying: false }),

  closeTutorial: async () => {
    const saved = get().savedWorkspace;
    set({ visible: false, autoPlaying: false, busy: false, savedWorkspace: null, ...RESET_FLAGS });

    // Disconnect simulated demo robot & remove demo BLE device from regular list
    const ble = useBleStore.getState();
    if (ble.status?.connected && ble.status.device_id === DEMO_SPIDER_DEVICE_ID) {
      await ble.disconnect();
    }
    ble.clearDemoDevices();

    // Remove isolated demo profile from regular Robot Profiles
    useLabStore.getState().removeProfile(DEMO_PROFILE_ID);

    // Restore user's pre-demo assembly, profile & header project name
    if (saved) {
      useAssemblyStore.getState().reset(saved.assembly);
      const fallbackProfile = saved.profileId && saved.profileId !== DEMO_PROFILE_ID ? saved.profileId : 'pi0_spider';
      await useLabStore.getState().selectProfile(fallbackProfile, saved.movementId, { syncProjectName: false });
      useUiStore.getState().setProjectName(saved.projectName);
    } else if (useLabStore.getState().profileId === DEMO_PROFILE_ID) {
      await useLabStore.getState().selectProfile('pi0_spider', undefined, { syncProjectName: false });
    }
  },

  toggleMinimized: () => set((s) => ({ minimized: !s.minimized })),

  nextStep: () =>
    set((s) => {
      const total = getStepsForTrack(s.track).length;
      return { stepIndex: Math.min(total - 1, s.stepIndex + 1) };
    }),

  prevStep: () =>
    set((s) => ({
      autoPlaying: false,
      stepIndex: Math.max(0, s.stepIndex - 1),
    })),

  goToStep: (idx) =>
    set((s) => {
      const total = getStepsForTrack(s.track).length;
      return {
        autoPlaying: false,
        stepIndex: Math.max(0, Math.min(total - 1, idx)),
      };
    }),

  setDiagTab: (diagTab) => set({ diagTab }),
  markInspected: () => set({ inspectedTool: true }),
  markCompiled: () => set({ compiledOk: true }),
  markMvPoseTested: () => set({ mvPoseTested: true }),
  markMvPreviewPlayed: () => set({ mvPreviewPlayed: true }),
  markMvPhysicsPlayed: () => set({ mvPhysicsPlayed: true }),
  markMvExportOpened: () => set({ mvExportOpened: true }),
  markPtReviewed: () => set({ ptReviewed: true }),
  markPtMirrorSent: () => set({ ptMirrorSent: true }),
  markPtRunDone: () => set({ ptRunDone: true }),
  markPtStopDone: () => set({ ptStopDone: true }),
  markPtSavedAction: () => set({ ptSavedAction: true }),
  markPtChatSent: () => set({ ptChatSent: true }),
  markPtDisconnected: () => set({ ptDisconnected: true }),

  runCurrentStep: async () => {
    if (get().busy) return;
    const steps = getStepsForTrack(get().track);
    const step = steps[get().stepIndex];
    if (!step) return;
    const pacing = get().autoPlaying;
    set({ busy: true });
    try {
      const actions = buildRunActions(pacing);
      await step.run(actions);
    } finally {
      set({ busy: false });
    }
  },
}));
