import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import type { BleStatus, ProfileSummary, SimStatusSnapshot } from '../api/types';
import { PrimitiveModal } from '../components/build/PrimitiveModal';
import { ServoModal } from '../components/build/ServoModal';
import { KeyframeModal } from '../components/movements/KeyframeModal';
import { MovementsPanel } from '../components/movements/MovementsPanel';
import { SpiderTutorialDeck } from '../components/tutorial/SpiderTutorialDeck';
import { TutorialMenu } from '../components/tutorial/TutorialMenu';
import { MOVEMENTS_TUTORIAL_STEPS, PHYSICAL_TEST_TUTORIAL_STEPS } from '../lib/demoTutorials';
import {
  DEMO_MOVEMENT_ID,
  DEMO_PROFILE_ID,
  DEMO_SPIDER_DEVICE_ID,
  DEMO_SPIDER_DEVICE_NAME,
  SPIDER_ROBOT_NAME,
  SPIDER_TUTORIAL_STEPS,
} from '../lib/spiderTutorial';
import { useAssemblyStore } from '../store/assemblyStore';
import { useBleStore } from '../store/bleStore';
import { useLabStore } from '../store/labStore';
import { getTutorialEvalContext, useTutorialStore } from '../store/tutorialStore';
import { useUiStore } from '../store/uiStore';

function makeDemoProfile(): ProfileSummary {
  return {
    id: DEMO_PROFILE_ID,
    name: SPIDER_ROBOT_NAME,
    robot_type: 'custom',
    version: '1.0.0',
    joint_count: 8,
    confidence_label: 'Estimated model',
    joints: [20, 21, 22, 23, 24, 25, 26, 27].map((gpio) => ({
      name: `j_${gpio}`,
      label: `Joint ${gpio}`,
      gpio_pin: gpio,
      control_mode: 'position' as const,
    })),
    builtin_movement_count: 0,
    builtin_movements: [],
  };
}

function makeRegularSpiderProfile(): ProfileSummary {
  return {
    id: 'pi0_spider',
    name: 'Pi0 Spider',
    robot_type: 'spider',
    version: '1.0.0',
    joint_count: 8,
    confidence_label: 'Estimated model',
    joints: [20, 21, 22, 23, 24, 25, 26, 27].map((gpio) => ({
      name: `j_${gpio}`,
      label: `Joint ${gpio}`,
      gpio_pin: gpio,
      control_mode: 'position' as const,
    })),
    builtin_movement_count: 0,
    builtin_movements: [],
  };
}

function makeSnapshot(overrides: Partial<SimStatusSnapshot> = {}): SimStatusSnapshot {
  return {
    profile_id: DEMO_PROFILE_ID,
    movement_id: DEMO_MOVEMENT_ID,
    mode: 'pose_preview',
    state: 'completed',
    sim_time_s: 1.2,
    duration_s: 1.2,
    wall_time_s: 1.2,
    progress: 1,
    base_pos_m: [0, 0, 0.05],
    base_quat_wxyz: [1, 0, 0, 0],
    tilt_rad: 0.02,
    fell_over: false,
    rmse_rad: 0.01,
    max_error_rad: 0.02,
    failure_reasons: [],
    saturated_actuators: [],
    joints: [],
    bodies: {},
    evidence: {
      contract_checked: true,
      simulation_tested: false,
      simulation_passed: false,
      physically_validated: false,
      deployed: false,
    },
    logs: [],
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  useAssemblyStore.getState().reset();
  useUiStore.setState({ leftPanel: null, rightOpen: false, tool: 'select', modal: null, toasts: [] });
  useLabStore.setState({
    profiles: [makeRegularSpiderProfile()],
    profileId: 'pi0_spider',
    presetAssembly: null,
    movements: [],
    movementId: null,
    movement: null,
    simMode: 'pose_preview',
    snapshot: null,
    previewTargets: {},
  });
  useBleStore.setState({
    status: null,
    devices: [{ id: 'mock-pi0', name: 'Mock Pi0 (offline rehearsal)', is_mock: true }],
    deviceId: 'mock-pi0',
    scanning: false,
    busy: false,
    mirror: false,
    log: [],
    chat: [],
    staged: [],
  });
  useTutorialStore.setState({
    visible: false,
    track: 'build',
    mode: 'active',
    minimized: false,
    stepIndex: 0,
    autoPlaying: false,
    busy: false,
    savedWorkspace: null,
    compiledOk: false,
    inspectedTool: false,
    diagTab: 'result',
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
  });
});

describe('Tutorial Dropdown Menu & Demo Isolation', () => {
  it('renders Tutorial dropdown with Build Demo, Movements Demo, and Physical Test Demo', async () => {
    const user = userEvent.setup();
    render(<TutorialMenu />);

    const trigger = screen.getByRole('button', { name: /Tutorial/i });
    expect(trigger).toBeTruthy();

    await user.click(trigger);

    expect(screen.getByRole('menuitem', { name: /Build Demo/i })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Movements Demo/i })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Physical Test Demo/i })).toBeTruthy();
  });

  it('hides Pi0 Spider Custom from regular Robot Profiles and restores workspace on demo exit', async () => {
    // User starts with a regular custom box in their workspace on pi0_spider
    useAssemblyStore.getState().addPrimitive({
      name: 'user_custom_part',
      kind: 'box',
      size_m: [0.02, 0.02, 0.02],
      mass_kg: 0.05,
      rgba: [0.5, 0.5, 0.5, 1],
    });

    const demoProfile = makeDemoProfile();
    vi.spyOn(api, 'compile').mockImplementation(async (assembly) => ({
      ok: true,
      assembly,
      xml: '<mujoco/>',
      profile: demoProfile,
      status: makeSnapshot(),
      nbody: 19,
      njnt: 8,
      nu: 8,
    }));
    vi.spyOn(api, 'movements').mockResolvedValue({ movements: [] });
    vi.spyOn(api, 'simLoad').mockResolvedValue(makeSnapshot());
    vi.spyOn(api, 'preset').mockResolvedValue({
      profile: makeRegularSpiderProfile(),
      assembly: useAssemblyStore.getState().assembly,
      movements: [],
    });
    vi.spyOn(api, 'bleScan').mockResolvedValue({
      devices: [
        { id: DEMO_SPIDER_DEVICE_ID, name: DEMO_SPIDER_DEVICE_NAME, rssi: -38, is_mock: false },
        { id: 'mock-pi0', name: 'Mock Pi0 (offline rehearsal)', is_mock: true },
      ],
    });

    // Enter Movements Demo -> isolated demo_pi0_spider becomes active
    await useTutorialStore.getState().startTrack('movements', false);
    expect(useLabStore.getState().profileId).toBe(DEMO_PROFILE_ID);
    expect(useLabStore.getState().profiles.some((p) => p.id === DEMO_PROFILE_ID)).toBe(true);

    // Simulate discovering Ninja Spider in BLE store
    await useBleStore.getState().scan(true);
    expect(useBleStore.getState().devices.some((d) => d.id === DEMO_SPIDER_DEVICE_ID)).toBe(true);

    // Exit demo -> restores user's regular workspace & removes demo profile + simulated BLE robot
    await useTutorialStore.getState().closeTutorial();

    expect(useTutorialStore.getState().visible).toBe(false);
    expect(useLabStore.getState().profileId).toBe('pi0_spider');
    expect(useLabStore.getState().profiles.some((p) => p.id === DEMO_PROFILE_ID)).toBe(false);
    expect(useBleStore.getState().devices.some((d) => d.id === DEMO_SPIDER_DEVICE_ID)).toBe(false);
    expect(useAssemblyStore.getState().assembly.primitives[0]?.id).toBe('user_custom_part');

    // Defense-in-depth: even if demo_pi0_spider were in profiles outside demo mode, MovementsPanel hides it
    useLabStore.getState().registerCustomProfile(demoProfile);
    render(<MovementsPanel />);
    const select = screen.getByLabelText(/Robot profile/i) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.text);
    expect(optionTexts).toContain('Pi0 Spider');
    expect(optionTexts).not.toContain(SPIDER_ROBOT_NAME);
  });
});

describe('Build Demo (12 Steps)', () => {
  it('builds a complete 8-servo, 18-part Pi0 Spider Custom and compiles into isolated demo profile', async () => {
    vi.spyOn(api, 'validate').mockResolvedValue({
      valid: true,
      errors: [],
      warnings: [],
      assigned_gpios: [20, 21, 22, 23, 24, 25, 26, 27],
    });
    const compileSpy = vi.spyOn(api, 'compile').mockImplementation(async (assembly) => ({
      ok: true,
      assembly,
      xml: '<mujoco/>',
      profile: makeDemoProfile(),
      status: makeSnapshot({ state: 'idle' }),
      nbody: 19,
      njnt: 8,
      nu: 8,
    }));
    vi.spyOn(api, 'movements').mockResolvedValue({ movements: [] });
    vi.spyOn(api, 'simLoad').mockResolvedValue(makeSnapshot({ state: 'idle' }));

    await useTutorialStore.getState().startTrack('build', false);
    expect(useUiStore.getState().leftPanel).toBe('build');
    expect(useAssemblyStore.getState().assembly.primitives).toHaveLength(0);

    for (let i = 0; i < SPIDER_TUTORIAL_STEPS.length; i++) {
      useTutorialStore.getState().goToStep(i);
      await useTutorialStore.getState().runCurrentStep();
      const ctx = getTutorialEvalContext();
      expect(SPIDER_TUTORIAL_STEPS[i].isComplete(ctx), `Build step ${i + 1}`).toBe(true);
    }

    const { assembly } = useAssemblyStore.getState();
    expect(assembly.name).toBe(SPIDER_ROBOT_NAME);
    expect(assembly.primitives).toHaveLength(10);
    expect(assembly.servos).toHaveLength(8);
    expect(assembly.servos.map((s) => s.gpio_pin).sort((a, b) => a - b)).toEqual([20, 21, 22, 23, 24, 25, 26, 27]);
    expect(compileSpy).toHaveBeenCalledWith(expect.objectContaining({ name: SPIDER_ROBOT_NAME }), 'demo');
    expect(useTutorialStore.getState().compiledOk).toBe(true);
    expect(useUiStore.getState().rightOpen).toBe(true);
  });

  it('offers 1-click Fill Specs helpers in PrimitiveModal and ServoModal during Build Demo', async () => {
    const user = userEvent.setup();
    await useTutorialStore.getState().startTrack('build', false);
    useTutorialStore.getState().goToStep(1);

    const onCloseBox = vi.fn();
    render(<PrimitiveModal kind="box" onClose={onCloseBox} />);
    await user.click(screen.getByRole('button', { name: 'Fill Specs' }));
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(onCloseBox).toHaveBeenCalled();
    expect(useAssemblyStore.getState().assembly.primitives[0]?.id).toBe('spider_chassis');
    cleanup();

    useTutorialStore.getState().goToStep(3);
    const onCloseServo = vi.fn();
    render(<ServoModal model="mg90s_180" onClose={onCloseServo} />);
    await user.click(screen.getByRole('button', { name: 'Fill Specs' }));
    await user.click(screen.getByRole('button', { name: 'Create Servo' }));
    expect(onCloseServo).toHaveBeenCalled();
    expect(useAssemblyStore.getState().assembly.servos[0]?.gpio_pin).toBe(25);
  });
});

describe('Movements Demo (8 Steps)', () => {
  it('completes all 8 Movements Demo steps on isolated Pi0 Spider Custom', async () => {
    vi.spyOn(api, 'compile').mockImplementation(async (assembly) => ({
      ok: true,
      assembly,
      xml: '<mujoco/>',
      profile: makeDemoProfile(),
      status: makeSnapshot({ state: 'idle' }),
      nbody: 19,
      njnt: 8,
      nu: 8,
    }));
    vi.spyOn(api, 'movements').mockResolvedValue({ movements: [] });
    vi.spyOn(api, 'simLoad').mockResolvedValue(makeSnapshot({ state: 'idle' }));
    vi.spyOn(api, 'simPreview').mockResolvedValue(makeSnapshot({ state: 'idle' }));
    vi.spyOn(api, 'saveMovement').mockImplementation(async (m) => ({
      ...m,
      duration_ms: 1400,
      status: makeSnapshot({ state: 'idle' }),
    }));
    vi.spyOn(api, 'simControl').mockImplementation(async (_action, mode) =>
      makeSnapshot({
        mode: mode ?? 'pose_preview',
        state: 'completed',
        evidence: {
          contract_checked: true,
          simulation_tested: mode === 'physics_run',
          simulation_passed: mode === 'physics_run',
          physically_validated: false,
          deployed: false,
        },
      }),
    );

    await useTutorialStore.getState().startTrack('movements', false);
    render(<SpiderTutorialDeck />);
    expect(screen.getByText(/MOVEMENTS DEMO/i)).toBeTruthy();

    for (let i = 0; i < MOVEMENTS_TUTORIAL_STEPS.length; i++) {
      await act(async () => {
        useTutorialStore.getState().goToStep(i);
        await useTutorialStore.getState().runCurrentStep();
      });
      const ctx = getTutorialEvalContext();
      expect(MOVEMENTS_TUTORIAL_STEPS[i].isComplete(ctx), `Movements step ${i + 1}`).toBe(true);
    }

    expect(useLabStore.getState().movementId).toBe(DEMO_MOVEMENT_ID);
    expect(useUiStore.getState().modal?.type).toBe('exportPi0');
  });

  it('provides Fill 4-Step Wave helper inside KeyframeModal during Movements Demo', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'compile').mockImplementation(async (assembly) => ({
      ok: true,
      assembly,
      xml: '<mujoco/>',
      profile: makeDemoProfile(),
      status: makeSnapshot({ state: 'idle' }),
      nbody: 19,
      njnt: 8,
      nu: 8,
    }));
    vi.spyOn(api, 'movements').mockResolvedValue({ movements: [] });
    vi.spyOn(api, 'simLoad').mockResolvedValue(makeSnapshot({ state: 'idle' }));
    vi.spyOn(api, 'simPreview').mockResolvedValue(makeSnapshot({ state: 'idle' }));
    const saveSpy = vi.spyOn(api, 'saveMovement').mockImplementation(async (m) => ({
      ...m,
      duration_ms: 1400,
      status: makeSnapshot({ state: 'idle' }),
    }));

    await useTutorialStore.getState().startTrack('movements', false);
    useTutorialStore.getState().goToStep(3); // Step 4: Author & Save

    const onClose = vi.fn();
    render(<KeyframeModal onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Fill 4-Step Wave' }));
    await user.click(screen.getByRole('button', { name: 'Save Movement' }));

    expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ id: DEMO_MOVEMENT_ID, profile_id: DEMO_PROFILE_ID }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('Physical Test Demo (8 Steps — Simulated Ninja Spider)', () => {
  it('completes all 8 Physical Test steps including BLE scan, Ninja Spider connect, mirror, lockstep, E-STOP, save & chat, and disconnect', async () => {
    vi.spyOn(api, 'compile').mockImplementation(async (assembly) => ({
      ok: true,
      assembly,
      xml: '<mujoco/>',
      profile: makeDemoProfile(),
      status: makeSnapshot({ state: 'idle' }),
      nbody: 19,
      njnt: 8,
      nu: 8,
    }));
    vi.spyOn(api, 'movements').mockResolvedValue({ movements: [] });
    vi.spyOn(api, 'simLoad').mockResolvedValue(makeSnapshot({ state: 'idle' }));
    vi.spyOn(api, 'simPreview').mockResolvedValue(makeSnapshot({ state: 'idle' }));
    vi.spyOn(api, 'saveMovement').mockImplementation(async (m) => ({
      ...m,
      duration_ms: 1400,
      status: makeSnapshot({ state: 'idle' }),
    }));
    vi.spyOn(api, 'simControl').mockResolvedValue(
      makeSnapshot({
        mode: 'physics_run',
        state: 'completed',
        evidence: {
          contract_checked: true,
          simulation_tested: true,
          simulation_passed: true,
          physically_validated: false,
          deployed: false,
        },
      }),
    );

    const connectedBle: BleStatus = {
      connected: true,
      mode: 'ble',
      device_id: DEMO_SPIDER_DEVICE_ID,
      device_name: DEMO_SPIDER_DEVICE_NAME,
      robot_info: { robot_type: 'spider', simulated: true },
      execution_status: 'idle',
      pin_check: { compatible: true, missing_pins: [], collisions: [] },
      logs: [],
    };
    const disconnectedBle: BleStatus = {
      connected: false,
      mode: 'mock',
      device_id: null,
      device_name: null,
      robot_info: null,
      execution_status: 'idle',
      pin_check: { compatible: true, missing_pins: [], collisions: [] },
      logs: [],
    };

    const scanSpy = vi.spyOn(api, 'bleScan').mockResolvedValue({
      devices: [
        { id: DEMO_SPIDER_DEVICE_ID, name: DEMO_SPIDER_DEVICE_NAME, rssi: -38, is_mock: false },
        { id: 'mock-pi0', name: 'Mock Pi0 (offline rehearsal)', is_mock: true },
      ],
    });
    vi.spyOn(api, 'bleConnect').mockResolvedValue(connectedBle);
    vi.spyOn(api, 'bleMirror').mockResolvedValue(connectedBle);
    vi.spyOn(api, 'bleRun').mockResolvedValue({ ...connectedBle, execution_status: 'completed' });
    vi.spyOn(api, 'bleStop').mockResolvedValue({ ...connectedBle, execution_status: 'stopped' });
    vi.spyOn(api, 'bleSaveAction').mockResolvedValue(connectedBle);
    vi.spyOn(api, 'bleChat').mockResolvedValue({
      ok: true,
      reply: '[Ninja Spider] Performing "Spider Wave Greeting" on GPIO 24 & 25!',
      stock_pi0_note: '',
    });
    vi.spyOn(api, 'bleDisconnect').mockResolvedValue(disconnectedBle);

    await useTutorialStore.getState().startTrack('physical_test', false);
    render(<SpiderTutorialDeck />);
    expect(screen.getByText(/PHYSICAL TEST DEMO/i)).toBeTruthy();

    for (let i = 0; i < PHYSICAL_TEST_TUTORIAL_STEPS.length; i++) {
      await act(async () => {
        useTutorialStore.getState().goToStep(i);
        await useTutorialStore.getState().runCurrentStep();
      });
      const ctx = getTutorialEvalContext();
      expect(PHYSICAL_TEST_TUTORIAL_STEPS[i].isComplete(ctx), `Physical Test step ${i + 1}`).toBe(true);
    }

    expect(scanSpy).toHaveBeenCalledWith(true);
    expect(useBleStore.getState().status?.connected).toBe(false);
    expect(useBleStore.getState().chat.some((c) => c.text.includes('Ninja Spider'))).toBe(true);
  });
});
