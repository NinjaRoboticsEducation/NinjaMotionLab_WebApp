import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { BuildPanel } from '../components/build/BuildPanel';
import { ServoModal } from '../components/build/ServoModal';
import { Header } from '../components/layout/Header';
import { KeyframeModal } from '../components/movements/KeyframeModal';
import { MovementsPanel } from '../components/movements/MovementsPanel';
import { RightPanel } from '../components/simulate/RightPanel';
import { EvidenceBadges } from '../components/ui/primitives';
import { MG90S_SHAFT_OFFSET_M } from '../lib/assembly';
import { calibrationError, calibrationFieldErrors } from '../lib/calibration';
import { rotateCameraOffset } from '../lib/camera';
import { useAssemblyStore } from '../store/assemblyStore';
import { useBleStore } from '../store/bleStore';
import { useLabStore } from '../store/labStore';
import { useUiStore } from '../store/uiStore';

function srgbChannelToLinear(c8: number): number {
  const s = c8 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  useAssemblyStore.getState().reset();
  useUiStore.setState({ leftPanel: null, rightOpen: false, tool: 'select', modal: null, toasts: [] });
  useBleStore.setState({ status: null, staged: [], mirror: false, busy: false });
  useLabStore.setState({
    profiles: [],
    profileId: 'pi0_spider',
    movements: [],
    movementId: null,
    movement: null,
    simMode: 'pose_preview',
    snapshot: null,
  });
});

describe('assemblyStore — Undo / Redo, GPIO 20-27 guard & C10 rotated detach', () => {
  it('supports undo and redo across primitive additions, snaps, and deletes', () => {
    const store = useAssemblyStore.getState();
    const boxId = store.addPrimitive({
      name: 'base',
      kind: 'box',
      size_m: [0.03, 0.03, 0.02],
      mass_kg: 0.045,
      rgba: [0.55, 0.58, 0.62, 1],
    });
    const servoId = useAssemblyStore.getState().addServo({
      servo_model: 'mg90s_180',
      gpio_pin: 20,
      joint_name: 'hip_left',
      mounting_sign: 1,
    });
    useAssemblyStore.getState().snapTo(servoId, boxId, `${boxId}_top`);

    expect(useAssemblyStore.getState().assembly.servos[0].parent_id).toBe(boxId);

    // Undo snap
    useAssemblyStore.getState().undo();
    expect(useAssemblyStore.getState().assembly.servos[0].parent_id).toBeNull();

    // Undo addServo
    useAssemblyStore.getState().undo();
    expect(useAssemblyStore.getState().assembly.servos).toHaveLength(0);

    // Redo addServo + snap
    useAssemblyStore.getState().redo();
    useAssemblyStore.getState().redo();
    expect(useAssemblyStore.getState().assembly.servos).toHaveLength(1);
    expect(useAssemblyStore.getState().assembly.servos[0].parent_id).toBe(boxId);
  });

  it('rejects duplicate or out-of-range GPIO pins', () => {
    useAssemblyStore.getState().addServo({
      servo_model: 'mg90s_180',
      gpio_pin: 20,
      joint_name: 'hip_left',
      mounting_sign: 1,
    });

    expect(() =>
      useAssemblyStore.getState().addServo({
        servo_model: 'mg90s_180',
        gpio_pin: 20,
        joint_name: 'hip_right',
        mounting_sign: 1,
      }),
    ).toThrow(/already used/i);

    expect(() =>
      useAssemblyStore.getState().addServo({
        servo_model: 'mg90s_360',
        gpio_pin: 18,
        joint_name: 'wheel',
        mounting_sign: 1,
      }),
    ).toThrow(/20–27/);
  });

  it('preserves full world position and quaternion when detaching under a rotated parent (C10)', () => {
    const qz90: [number, number, number, number] = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    useAssemblyStore.getState().reset({
      schema_version: 'nml.assembly/1.0',
      name: 'RotatedTest',
      floating_base: true,
      primitives: [
        {
          id: 'parent_box',
          kind: 'box',
          parent_id: null,
          attach_site: null,
          pos_m: [1, 0, 0],
          quat_wxyz: qz90,
          size_m: [0.02, 0.02, 0.02],
          mass_kg: 0.05,
          rgba: [0.5, 0.5, 0.5, 1],
          mesh_asset: null,
        },
        {
          id: 'child_box',
          kind: 'box',
          parent_id: 'parent_box',
          attach_site: 'parent_box_front',
          pos_m: [1, 0, 0],
          quat_wxyz: [1, 0, 0, 0],
          size_m: [0.01, 0.01, 0.01],
          mass_kg: 0.02,
          rgba: [0.8, 0.2, 0.2, 1],
          mesh_asset: null,
        },
      ],
      servos: [],
    });

    useAssemblyStore.getState().detach('child_box');
    const detached = useAssemblyStore.getState().assembly.primitives.find((p) => p.id === 'child_box')!;
    expect(detached.parent_id).toBeNull();
    expect(detached.attach_site).toBeNull();
    expect(detached.pos_m[0]).toBeCloseTo(1, 5);
    expect(detached.pos_m[1]).toBeCloseTo(1, 5);
    expect(detached.pos_m[2]).toBeCloseTo(0, 5);
    expect(detached.quat_wxyz[0]).toBeCloseTo(Math.SQRT1_2, 5);
    expect(detached.quat_wxyz[3]).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('accounts for MG90S_SHAFT_OFFSET_M when detaching from a servo horn_mount (C10)', () => {
    const qz90: [number, number, number, number] = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    useAssemblyStore.getState().reset({
      schema_version: 'nml.assembly/1.0',
      name: 'HornTest',
      floating_base: true,
      primitives: [
        {
          id: 'arm',
          kind: 'box',
          parent_id: 'servo_hip',
          attach_site: 'servo_hip_horn_mount',
          pos_m: [0.01, 0, 0],
          quat_wxyz: [1, 0, 0, 0],
          size_m: [0.01, 0.01, 0.01],
          mass_kg: 0.02,
          rgba: [0.8, 0.2, 0.2, 1],
          mesh_asset: null,
        },
      ],
      servos: [
        {
          id: 'servo_hip',
          joint_name: 'hip',
          servo_model: 'mg90s_180',
          gpio_pin: 20,
          mounting_sign: 1,
          parent_id: null,
          attach_site: null,
          pos_m: [0, 0, 0],
          quat_wxyz: qz90,
          cal_180: null,
          cal_360: null,
        },
      ],
    });

    useAssemblyStore.getState().detach('arm');
    const arm = useAssemblyStore.getState().assembly.primitives[0];
    // Local x = MG90S_SHAFT_OFFSET_M[0] + 0.01, rotated +90 deg around Z -> +Y
    expect(arm.pos_m[0]).toBeCloseTo(0, 5);
    expect(arm.pos_m[1]).toBeCloseTo(MG90S_SHAFT_OFFSET_M[0] + 0.01, 5);
    expect(arm.pos_m[2]).toBeCloseTo(MG90S_SHAFT_OFFSET_M[2], 5);
    expect(arm.quat_wxyz[0]).toBeCloseTo(Math.SQRT1_2, 5);
    expect(arm.quat_wxyz[3]).toBeCloseTo(Math.SQRT1_2, 5);
  });
});

describe('ServoModal & C13 — Strict calibration validation & GPIO 20–27 blocking', () => {
  it('disables already-assigned GPIO pins and auto-selects the next free pin', async () => {
    const user = userEvent.setup();
    useAssemblyStore.getState().addServo({
      servo_model: 'mg90s_180',
      gpio_pin: 20,
      joint_name: 'hip_left',
      mounting_sign: 1,
    });

    const onClose = vi.fn();
    render(<ServoModal model="mg90s_180" onClose={onClose} />);

    const pin20 = screen.getByRole('radio', { name: /GPIO 20.*in use/i });
    const pin21 = screen.getByRole('radio', { name: /GPIO 21.*available/i });
    expect(pin20).toBeDisabled();
    expect(pin21).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Create Servo' }));
    expect(useAssemblyStore.getState().assembly.servos).toHaveLength(2);
    expect(useAssemblyStore.getState().assembly.servos[1].gpio_pin).toBe(21);
    expect(onClose).toHaveBeenCalled();
  });

  it('enforces backend schemas/assembly.py bounds and integer rules for 180° and 360° servos (C13)', () => {
    // Out-of-bounds angle_min_deg (-180 rejected, backend requires [-90, 0])
    const errs180 = calibrationFieldErrors('mg90s_180', {
      angle_min_deg: -180,
      angle_center_deg: 50,
      angle_max_deg: 180,
      pulse_min_us: 500.5,
      pulse_center_us: 1500,
      pulse_max_us: 2500,
      speed_percent: 80.5,
    });
    expect(errs180.angle_min_deg).toMatch(/−90…0/);
    expect(errs180.angle_center_deg).toMatch(/−45…45/);
    expect(errs180.angle_max_deg).toMatch(/0…90/);
    expect(errs180.pulse_min_us).toMatch(/integer/i);
    expect(errs180.speed_percent).toMatch(/integer/i);

    // 360° bounds: stop_pulse_us in [1350, 1650], max_rad_s > 0.5 && <= 20
    const errs360 = calibrationFieldErrors('mg90s_360', {
      pulse_min_us: 500,
      stop_pulse_us: 1300,
      pulse_max_us: 2500,
      max_rad_s: 0.4,
      spin_polarity: 2,
    });
    expect(errs360.stop_pulse_us).toMatch(/1350–1650/);
    expect(errs360.max_rad_s).toMatch(/0\.5/);
    expect(errs360.spin_polarity).toMatch(/\+1 or −1/);

    expect(
      calibrationError('mg90s_360', {
        stop_pulse_us: 1500,
        pulse_min_us: 500,
        pulse_max_us: 2500,
        max_rad_s: 10.5,
        spin_polarity: -1,
      }),
    ).toBeNull();
  });
});

describe('U03 — WCAG 2.2 AA button contrast (>= 4.5:1)', () => {
  it('verifies all button background tokens meet >= 4.5:1 sRGB contrast against white and --nml-text', () => {
    const fgWhite = '#ffffff';
    const fgText = '#f3f5f8';
    const tokens: Record<string, string> = {
      '--nml-blue': '#1f68b5',
      '--nml-blue-hover': '#2370c2',
      '--nml-blue-press': '#185291',
      '--nml-danger': '#b82e27',
      '--nml-danger-hover': '#c9352d',
      '--nml-gray-btn': '#525866',
      '--nml-gray-btn-hover': '#5e6575',
      '--nml-tab-inactive': '#525866',
    };

    for (const [token, bg] of Object.entries(tokens)) {
      expect(contrastRatio(fgWhite, bg), `${token} (${bg}) vs #fff`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(fgText, bg), `${token} (${bg}) vs ${fgText}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('U01 — Responsive narrow-viewport drawer auto-collapse', () => {
  it('auto-closes opposite drawer on narrow viewports (< 980px) while allowing both on wide viewports', () => {
    const origWidth = window.innerWidth;
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 768 });
      useUiStore.getState().toggleLeft('build');
      expect(useUiStore.getState().leftPanel).toBe('build');
      expect(useUiStore.getState().rightOpen).toBe(false);

      useUiStore.getState().toggleRight();
      expect(useUiStore.getState().rightOpen).toBe(true);
      expect(useUiStore.getState().leftPanel).toBeNull();

      useUiStore.getState().toggleLeft('movements');
      expect(useUiStore.getState().leftPanel).toBe('movements');
      expect(useUiStore.getState().rightOpen).toBe(false);

      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      useUiStore.getState().toggleRight();
      expect(useUiStore.getState().leftPanel).toBe('movements');
      expect(useUiStore.getState().rightOpen).toBe(true);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
    }
  });
});

describe('U02 & U04 — BuildPanel validation, MovementsPanel labels, and 360° KeyframeModal', () => {
  it('validates blank Robot Name inline in BuildPanel before compiling (U02)', async () => {
    const user = userEvent.setup();
    render(<BuildPanel />);
    await user.click(screen.getByRole('button', { name: 'Save & Compile' }));
    expect(screen.getByText(/Enter a Robot Name before compiling/i)).toBeTruthy();
    expect(screen.getByLabelText('Robot Name').getAttribute('aria-invalid')).toBe('true');
  });

  it('shows dynamic Custom movements heading and velocity telemetry units (U02, C18)', () => {
    useLabStore.setState({
      profileId: 'custom_assembly',
      profiles: [
        {
          id: 'custom_assembly',
          name: 'Rover',
          robot_type: 'custom',
          version: '1.0.0',
          joint_count: 1,
          confidence_label: 'Estimated model',
          joints: [{ name: 'wheel_l', label: 'Left Wheel', gpio_pin: 21, control_mode: 'velocity' }],
          builtin_movement_count: 0,
          builtin_movements: [],
        },
      ],
      movements: [{ id: 'spin', label: 'Spin', step_count: 0, origin: 'custom' }],
      movementId: 'spin',
      snapshot: {
        profile_id: 'custom_assembly',
        movement_id: 'spin',
        mode: 'physics_run',
        state: 'completed',
        sim_time_s: 1.0,
        duration_s: 1.0,
        wall_time_s: 0.5,
        progress: 1,
        base_pos_m: [0, 0, 0.05],
        base_quat_wxyz: [1, 0, 0, 0],
        tilt_rad: 0.01,
        fell_over: false,
        rmse_rad: 0,
        vel_rmse_rad_s: 0.25,
        max_error_rad: 0,
        simulation_passed: true,
        failure_reasons: [],
        saturated_actuators: [],
        joints: [
          {
            name: 'wheel_l',
            label: 'Left Wheel',
            gpio: 21,
            control_mode: 'velocity',
            target_rad: 0,
            observed_rad: 1.2,
            target_vel_rad_s: 5.25,
            observed_vel_rad_s: 5.0,
            saturated: false,
          },
        ],
        bodies: {},
        evidence: {
          contract_checked: true,
          simulation_tested: true,
          simulation_passed: true,
          physically_validated: false,
          deployed: false,
        },
        logs: [],
      },
    });

    render(<MovementsPanel />);
    expect(screen.getByText('Custom movements (1)')).toBeTruthy();
    expect(screen.getByText(/Vel RMSE 0\.250 rad\/s/)).toBeTruthy();
    expect(screen.getByText(/\+5\.250 rad\/s/)).toBeTruthy();
  });

  it('authors and submits 360° velocity segments in KeyframeModal (U04)', async () => {
    const user = userEvent.setup();
    const saveSpy = vi.fn().mockResolvedValue({
      id: 'spin_test',
      label: 'Spin Test',
      profile_id: 'custom_assembly',
      initial_pose_deg: {},
      steps: [],
      velocity_segments: [{ duration_ms: 1000, pin_speeds_norm: { '21': 0.5 } }],
    });
    useLabStore.setState({
      profileId: 'custom_assembly',
      profiles: [
        {
          id: 'custom_assembly',
          name: 'Rover',
          robot_type: 'custom',
          version: '1.0.0',
          joint_count: 1,
          confidence_label: 'Estimated model',
          joints: [{ name: 'wheel_l', label: 'Left Wheel', gpio_pin: 21, control_mode: 'velocity' }],
          builtin_movement_count: 0,
          builtin_movements: [],
        },
      ],
      saveMovement: saveSpy,
    });

    const onClose = vi.fn();
    render(<KeyframeModal onClose={onClose} />);
    expect(screen.getByText(/360° Velocity Segments/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '+ Add Velocity Segment' }));
    const speedInputs = screen.getAllByLabelText(/wheel_l speed/i);
    expect(speedInputs).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Save Movement' }));
    expect(saveSpy).toHaveBeenCalledTimes(1);
    const arg = saveSpy.mock.calls[0][0];
    expect(arg.velocity_segments).toHaveLength(2);
    expect(arg.velocity_segments[0].duration_ms).toBe(1000);
  });
});

describe('D01, D02, C20 — Evidence gating, MCP staging, and Link-Lost safety UI', () => {
  it('blocks Review Passing Run with error toast when simulation completed with fell_over (D01)', async () => {
    const user = userEvent.setup();
    useLabStore.setState({
      snapshot: {
        profile_id: 'pi0_spider',
        movement_id: 'spider_dance',
        mode: 'physics_run',
        state: 'completed',
        sim_time_s: 1.0,
        duration_s: 1.0,
        wall_time_s: 0.9,
        progress: 1,
        base_pos_m: [0, 0, 0.01],
        base_quat_wxyz: [1, 0, 0, 0],
        tilt_rad: 1.4,
        fell_over: true,
        rmse_rad: 0.2,
        max_error_rad: 0.3,
        simulation_passed: false,
        failure_reasons: ['Robot exceeded tilt threshold or fell over'],
        saturated_actuators: [],
        joints: [],
        bodies: {},
        evidence: {
          contract_checked: true,
          simulation_tested: true,
          simulation_passed: false,
          physically_validated: false,
          deployed: false,
        },
        logs: [],
      },
    });

    render(<RightPanel />);
    await user.click(screen.getByRole('button', { name: 'Review Passing Run' }));
    const toasts = useUiStore.getState().toasts;
    expect(toasts.some((t) => t.tone === 'error' && /fell over/i.test(t.text))).toBe(true);
  });

  it('renders Sim: failed badge when simulation_tested=true and simulation_passed=false (D01/D03)', () => {
    render(
      <EvidenceBadges
        evidence={{
          contract_checked: true,
          simulation_tested: true,
          simulation_passed: false,
          physically_validated: false,
          deployed: false,
        }}
      />,
    );
    expect(screen.getByText(/Sim: failed/)).toBeTruthy();
  });

  it('renders MCP staged confirmation cards and locks controls on unknown_link_lost (D02, C20)', () => {
    useLabStore.setState({ movementId: 'spider_walk_forward' });
    useBleStore.setState({
      status: {
        mode: 'ble',
        connected: false,
        device_id: 'pi0-1',
        device_name: 'Pi0',
        robot_info: null,
        pin_check: { compatible: true, missing_pins: [], collisions: [] },
        execution_status: 'unknown_link_lost',
        logs: [],
      },
      staged: [
        {
          id: 'stg-1',
          kind: 'physical_test',
          profile_id: 'pi0_spider',
          movement_id: 'spider_walk_forward',
          status: 'awaiting_human_confirmation',
          created_at: '2026-11-25T00:00:00Z',
        },
      ],
    });

    render(<RightPanel />);
    expect(screen.getByText(/Unknown — Link Lost/i)).toBeTruthy();
    expect(screen.getByText(/MCP Staged Physical Test/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).not.toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Live Pose Mirror/i })).toBeDisabled();
  });

  it('switches Simulate mode between Pose preview and Physics run in RightPanel', async () => {
    const user = userEvent.setup();
    render(<RightPanel />);
    expect(useLabStore.getState().simMode).toBe('pose_preview');
    await user.click(screen.getByRole('button', { name: 'Physics run' }));
    expect(useLabStore.getState().simMode).toBe('physics_run');
  });
});

describe('Header & ViewCube updates', () => {
  it('omits the top-left profile badge and updates the Project input when opening a robot profile or saving a new robot', async () => {
    useUiStore.setState({ projectName: 'First Project' });
    useLabStore.setState({
      profileId: 'pi0_spider',
      profiles: [
        {
          id: 'pi0_spider',
          name: 'Pi0 Spider',
          robot_type: 'spider',
          version: '1.0.0',
          joint_count: 8,
          confidence_label: 'Estimated model',
          joints: [],
          builtin_movement_count: 0,
          builtin_movements: [],
        },
        {
          id: 'pi0_humanoid',
          name: 'Pi0 Humanoid',
          robot_type: 'humanoid',
          version: '1.0.0',
          joint_count: 8,
          confidence_label: 'Estimated model',
          joints: [],
          builtin_movement_count: 0,
          builtin_movements: [],
        },
      ],
    });

    const { container } = render(<Header />);
    expect(container.querySelector('.header__profile')).toBeNull();
    expect((screen.getByLabelText('Project name') as HTMLInputElement).value).toBe('First Project');

    vi.spyOn(api, 'preset').mockResolvedValue({
      profile: useLabStore.getState().profiles[1],
      assembly: useAssemblyStore.getState().assembly,
      movements: [],
    });
    vi.spyOn(api, 'simLoad').mockResolvedValue({
      profile_id: 'pi0_humanoid',
      movement_id: null,
      mode: 'pose_preview',
      state: 'idle',
      sim_time_s: 0,
      duration_s: 0,
      wall_time_s: 0,
      progress: 0,
      base_pos_m: [0, 0, 0.09],
      base_quat_wxyz: [1, 0, 0, 0],
      tilt_rad: 0,
      fell_over: false,
      rmse_rad: 0,
      max_error_rad: 0,
      saturated_actuators: [],
      joints: [],
      bodies: {},
      evidence: { contract_checked: true, simulation_tested: false, physically_validated: false, deployed: false },
      logs: [],
    });

    await act(async () => {
      await useLabStore.getState().selectProfile('pi0_humanoid');
    });
    expect((screen.getByLabelText('Project name') as HTMLInputElement).value).toBe('Pi0 Humanoid');
  });

  it('rotates ViewCube camera offset by 90 degrees counter-clockwise (rollL) and 90 degrees clockwise (rollR)', () => {
    const start = new THREE.Vector3(0.32, -0.32, 0.2);

    // 90° counter-clockwise view rotation (camera rotates -90° around +Z: (x, y) -> (y, -x))
    const ccw = rotateCameraOffset(start, 'rollL');
    expect(ccw.x).toBeCloseTo(-0.32, 5);
    expect(ccw.y).toBeCloseTo(-0.32, 5);
    expect(ccw.z).toBeCloseTo(0.2, 5);

    // 90° clockwise view rotation (camera rotates +90° around +Z: (x, y) -> (-y, x))
    const cw = rotateCameraOffset(start, 'rollR');
    expect(cw.x).toBeCloseTo(0.32, 5);
    expect(cw.y).toBeCloseTo(0.32, 5);
    expect(cw.z).toBeCloseTo(0.2, 5);
  });
});
