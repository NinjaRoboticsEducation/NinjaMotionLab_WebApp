import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_SERVO_GPIOS,
  DEFAULT_CAL_180,
  type CompiledSegment,
  type EvidenceState,
  type MovementDocument,
  type MovementStep,
  type Primitive,
  type ProfileSummary,
  type Quat,
  type RobotAssembly,
  type Servo,
  type Speed,
} from './types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

export const PHYSICAL_MAX_VELOCITY_DEG_S = 600.0;
export const FMS_MULTIPLIERS: Record<Speed, number> = { F: 1.0, M: 0.75, S: 0.5 };

function quatFromEulerXyz(rxDeg: number, ryDeg: number, rzDeg: number): Quat {
  const rx = (rxDeg * Math.PI) / 360;
  const ry = (ryDeg * Math.PI) / 360;
  const rz = (rzDeg * Math.PI) / 360;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const w = cx * cy * cz + sx * sy * sz;
  const x = sx * cy * cz - cx * sy * sz;
  const y = cx * sy * cz + sx * cy * sz;
  const z = cx * cy * sz - sx * sy * cz;
  return [
    Math.round(w * 1e6) / 1e6,
    Math.round(x * 1e6) / 1e6,
    Math.round(y * 1e6) / 1e6,
    Math.round(z * 1e6) / 1e6,
  ];
}

export function selectPi0SequenceEasing(stepIndex: number, totalSteps: number): string {
  if (totalSteps <= 1) return 'ease_in_out_cubic';
  if (stepIndex === 0) return 'ease_in_cubic';
  if (stepIndex === totalSteps - 1) return 'ease_out_cubic';
  return 'linear';
}

export function evalPi0Easing(easingName: string, progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  switch (easingName) {
    case 'linear':
      return t;
    case 'ease_in':
      return t * t;
    case 'ease_out':
      return 1 - (1 - t) * (1 - t);
    case 'ease_in_out':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'ease_in_cubic':
      return t * t * t;
    case 'ease_out_cubic':
      return 1 - Math.pow(1 - t, 3);
    default:
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}

export function compilePi0Schedule(
  steps: MovementStep[],
  initialPoseDeg: Record<string, number>,
  speedLimitsPercent: Record<number, number>,
): CompiledSegment[] {
  if (!steps.length) {
    throw new Error('Movement must contain at least one step.');
  }

  const currentAngles: Record<number, number> = {};
  for (const [pinStr, ang] of Object.entries(initialPoseDeg)) {
    currentAngles[Number(pinStr)] = Number(ang);
  }

  let cumulativeS = 0;
  const compiled: CompiledSegment[] = [];

  for (let idx = 0; idx < steps.length; idx++) {
    const step = steps[idx];
    const moveEntries = Object.entries(step.moves ?? {});
    if (!moveEntries.length) {
      throw new Error(`Step ${idx + 1}: moves cannot be empty.`);
    }

    const perPinDur: Record<number, number> = {};
    const startAngles: Record<number, number> = {};
    const movesNum: Record<number, number> = {};
    const perServoNum: Record<number, Speed> = {};
    let maxDurS = 0;

    if (step.per_servo_speeds) {
      for (const [k, v] of Object.entries(step.per_servo_speeds)) {
        perServoNum[Number(k)] = v;
      }
    }

    for (const [pinStr, rawDeg] of moveEntries) {
      const pin = Number(pinStr);
      const targetDeg = Number(rawDeg);
      if (!Number.isFinite(targetDeg) || targetDeg < -90 || targetDeg > 90) {
        throw new Error(`Step ${idx + 1}: GPIO ${pin} angle ${targetDeg} outside [-90, 90].`);
      }
      const speedLimit = speedLimitsPercent[pin] ?? 80;
      if (speedLimit <= 0) {
        throw new Error(`GPIO ${pin} speed_percent must be > 0 (got ${speedLimit}).`);
      }
      const mode: Speed = perServoNum[pin] ?? step.speed ?? 'M';
      const mult = FMS_MULTIPLIERS[mode] ?? 0.75;
      const velocityDegS = PHYSICAL_MAX_VELOCITY_DEG_S * (speedLimit / 100) * mult;
      const startDeg = currentAngles[pin] ?? 0;
      startAngles[pin] = startDeg;
      const durS = Math.abs(targetDeg - startDeg) / velocityDegS;
      perPinDur[pin] = durS;
      if (durS > maxDurS) maxDurS = durS;
      currentAngles[pin] = targetDeg;
      movesNum[pin] = targetDeg;
    }

    const startMs = Math.floor(cumulativeS * 1000 + 0.5);
    cumulativeS += maxDurS;
    const endMs = Math.floor(cumulativeS * 1000 + 0.5);

    compiled.push({
      step_index: idx,
      easing: selectPi0SequenceEasing(idx, steps.length),
      start_ms: startMs,
      end_ms: endMs,
      start_angles_deg: startAngles,
      per_pin_duration_s: perPinDur,
      moves: movesNum,
      speed: step.speed ?? 'M',
      per_servo_speeds: Object.keys(perServoNum).length ? perServoNum : null,
    });
  }

  return compiled;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJson(v)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

export function computeAssemblySha256(assembly: RobotAssembly): string {
  return crypto.createHash('sha256').update(stableJson(assembly)).digest('hex');
}

export function computeMovementSha256(mov: MovementDocument): string {
  const payload = {
    id: mov.id,
    label: mov.label,
    profile_id: mov.profile_id,
    initial_pose_deg: mov.initial_pose_deg,
    steps: mov.steps,
    velocity_segments: mov.velocity_segments,
  };
  return crypto.createHash('sha256').update(stableJson(payload)).digest('hex');
}

export function buildPi0SpiderAssembly(): RobotAssembly {
  const primitives: Primitive[] = [
    {
      id: 'spider_chassis',
      kind: 'box',
      parent_id: null,
      attach_site: null,
      pos_m: [0, 0, 0],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.036, 0.036, 0.018],
      mass_kg: 0.095,
      rgba: [0.18, 0.21, 0.26, 1],
      mesh_asset: null,
    },
    {
      id: 'spider_top_shell',
      kind: 'box',
      parent_id: 'spider_chassis',
      attach_site: 'spider_chassis_top',
      pos_m: [0, 0, 0.022],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.032, 0.032, 0.008],
      mass_kg: 0.025,
      rgba: [0.16, 0.48, 0.78, 1],
      mesh_asset: null,
    },
  ];

  const legs: Array<[string, number, string, number, string, number, number, number]> = [
    ['fl', 25, 'left_front_leg', 24, 'left_front_foot', 1, 1, 45],
    ['rl', 20, 'left_rear_leg', 21, 'left_rear_foot', -1, 1, 135],
    ['rr', 23, 'right_rear_leg', 22, 'right_rear_foot', -1, -1, -135],
    ['fr', 27, 'right_front_leg', 26, 'right_front_foot', 1, -1, -45],
  ];

  const servos: Servo[] = [];
  for (const [tag, hipGpio, hipName, footGpio, footName, sx, sy, yawDeg] of legs) {
    const hipId = `servo_${hipName}`;
    const femurId = `femur_${tag}`;
    const footId = `servo_${footName}`;
    const tibiaId = `tibia_${tag}`;

    servos.push({
      id: hipId,
      joint_name: hipName,
      servo_model: 'mg90s_180',
      gpio_pin: hipGpio,
      mounting_sign: 1,
      parent_id: 'spider_chassis',
      attach_site: 'spider_chassis_center',
      pos_m: [sx * 0.038, sy * 0.038, -0.004],
      quat_wxyz: quatFromEulerXyz(0, 0, yawDeg),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    });
    primitives.push({
      id: femurId,
      kind: 'box',
      parent_id: hipId,
      attach_site: `${hipId}_horn_mount`,
      pos_m: [0.02, 0, 0.004],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.018, 0.008, 0.006],
      mass_kg: 0.012,
      rgba: [0.76, 0.8, 0.85, 1],
      mesh_asset: null,
    });
    servos.push({
      id: footId,
      joint_name: footName,
      servo_model: 'mg90s_180',
      gpio_pin: footGpio,
      mounting_sign: 1,
      parent_id: femurId,
      attach_site: `${femurId}_right`,
      pos_m: [0.022, 0, -0.004],
      quat_wxyz: quatFromEulerXyz(90, 0, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    });
    primitives.push({
      id: tibiaId,
      kind: 'capsule',
      parent_id: footId,
      attach_site: `${footId}_horn_mount`,
      pos_m: [0.012, -0.028, 0],
      quat_wxyz: quatFromEulerXyz(90, 0, 0),
      size_m: [0.007, 0.024, 0],
      mass_kg: 0.014,
      rgba: [0.24, 0.56, 0.88, 1],
      mesh_asset: null,
    });
  }

  return {
    schema_version: 'nml.assembly/1.0',
    name: 'Pi0 Spider',
    floating_base: true,
    primitives,
    servos,
  };
}

export function buildPi0HumanoidAssembly(): RobotAssembly {
  const primitives: Primitive[] = [
    {
      id: 'humanoid_torso',
      kind: 'box',
      parent_id: null,
      attach_site: null,
      pos_m: [0, 0, 0],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.032, 0.038, 0.036],
      mass_kg: 0.115,
      rgba: [0.18, 0.22, 0.28, 1],
      mesh_asset: null,
    },
    {
      id: 'humanoid_head',
      kind: 'box',
      parent_id: 'humanoid_torso',
      attach_site: 'humanoid_torso_top',
      pos_m: [0, 0, 0.048],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.026, 0.028, 0.018],
      mass_kg: 0.03,
      rgba: [0.22, 0.52, 0.84, 1],
      mesh_asset: null,
    },
  ];

  const servos: Servo[] = [
    {
      id: 'servo_left_hip',
      joint_name: 'left_hip',
      servo_model: 'mg90s_180',
      gpio_pin: 20,
      mounting_sign: 1,
      parent_id: 'humanoid_torso',
      attach_site: 'humanoid_torso_bottom',
      pos_m: [0, 0.022, -0.042],
      quat_wxyz: [1, 0, 0, 0],
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_right_hip',
      joint_name: 'right_hip',
      servo_model: 'mg90s_180',
      gpio_pin: 21,
      mounting_sign: 1,
      parent_id: 'humanoid_torso',
      attach_site: 'humanoid_torso_bottom',
      pos_m: [0, -0.022, -0.042],
      quat_wxyz: [1, 0, 0, 0],
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_left_foot',
      joint_name: 'left_foot',
      servo_model: 'mg90s_180',
      gpio_pin: 22,
      mounting_sign: 1,
      parent_id: 'leg_left',
      attach_site: 'leg_left_bottom',
      pos_m: [0, 0, -0.024],
      quat_wxyz: quatFromEulerXyz(0, 90, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_right_foot',
      joint_name: 'right_foot',
      servo_model: 'mg90s_180',
      gpio_pin: 23,
      mounting_sign: 1,
      parent_id: 'leg_right',
      attach_site: 'leg_right_bottom',
      pos_m: [0, 0, -0.024],
      quat_wxyz: quatFromEulerXyz(0, 90, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_left_shoulder',
      joint_name: 'left_shoulder',
      servo_model: 'mg90s_180',
      gpio_pin: 24,
      mounting_sign: 1,
      parent_id: 'humanoid_torso',
      attach_site: 'humanoid_torso_left',
      pos_m: [0, 0.044, 0.014],
      quat_wxyz: quatFromEulerXyz(90, 0, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_right_shoulder',
      joint_name: 'right_shoulder',
      servo_model: 'mg90s_180',
      gpio_pin: 25,
      mounting_sign: -1,
      parent_id: 'humanoid_torso',
      attach_site: 'humanoid_torso_right',
      pos_m: [0, -0.044, 0.014],
      quat_wxyz: quatFromEulerXyz(-90, 0, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_left_arm',
      joint_name: 'left_arm',
      servo_model: 'mg90s_180',
      gpio_pin: 26,
      mounting_sign: 1,
      parent_id: 'servo_left_shoulder',
      attach_site: 'servo_left_shoulder_horn_mount',
      pos_m: [0, 0, 0.022],
      quat_wxyz: quatFromEulerXyz(0, 90, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
    {
      id: 'servo_right_arm',
      joint_name: 'right_arm',
      servo_model: 'mg90s_180',
      gpio_pin: 27,
      mounting_sign: -1,
      parent_id: 'servo_right_shoulder',
      attach_site: 'servo_right_shoulder_horn_mount',
      pos_m: [0, 0, 0.022],
      quat_wxyz: quatFromEulerXyz(0, 90, 0),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    },
  ];

  primitives.push(
    {
      id: 'leg_left',
      kind: 'box',
      parent_id: 'servo_left_hip',
      attach_site: 'servo_left_hip_horn_mount',
      pos_m: [0, 0, -0.02],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.012, 0.012, 0.016],
      mass_kg: 0.018,
      rgba: [0.78, 0.82, 0.86, 1],
      mesh_asset: null,
    },
    {
      id: 'leg_right',
      kind: 'box',
      parent_id: 'servo_right_hip',
      attach_site: 'servo_right_hip_horn_mount',
      pos_m: [0, 0, -0.02],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.012, 0.012, 0.016],
      mass_kg: 0.018,
      rgba: [0.78, 0.82, 0.86, 1],
      mesh_asset: null,
    },
    {
      id: 'foot_plate_left',
      kind: 'box',
      parent_id: 'servo_left_foot',
      attach_site: 'servo_left_foot_horn_mount',
      pos_m: [0.012, 0, 0.016],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.005, 0.02, 0.028],
      mass_kg: 0.022,
      rgba: [0.24, 0.56, 0.88, 1],
      mesh_asset: null,
    },
    {
      id: 'foot_plate_right',
      kind: 'box',
      parent_id: 'servo_right_foot',
      attach_site: 'servo_right_foot_horn_mount',
      pos_m: [0.012, 0, 0.016],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.005, 0.02, 0.028],
      mass_kg: 0.022,
      rgba: [0.24, 0.56, 0.88, 1],
      mesh_asset: null,
    },
    {
      id: 'forearm_left',
      kind: 'capsule',
      parent_id: 'servo_left_arm',
      attach_site: 'servo_left_arm_horn_mount',
      pos_m: [0, 0, 0.026],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.008, 0.02, 0],
      mass_kg: 0.014,
      rgba: [0.78, 0.82, 0.86, 1],
      mesh_asset: null,
    },
    {
      id: 'forearm_right',
      kind: 'capsule',
      parent_id: 'servo_right_arm',
      attach_site: 'servo_right_arm_horn_mount',
      pos_m: [0, 0, 0.026],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [0.008, 0.02, 0],
      mass_kg: 0.014,
      rgba: [0.78, 0.82, 0.86, 1],
      mesh_asset: null,
    },
  );

  return {
    schema_version: 'nml.assembly/1.0',
    name: 'Pi0 Humanoid',
    floating_base: true,
    primitives,
    servos,
  };
}

function prettyLabel(id: string): string {
  return id
    .replace(/^(spider|humanoid)_/, '')
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

interface RawDefaultsFile {
  robot_type: string;
  movements: Record<
    string,
    Array<{
      moves: Record<string, number>;
      speed?: Speed;
      per_servo_speeds?: Record<string, Speed>;
    }>
  >;
}

function loadDefaultsMovements(
  jsonRelPath: string,
  profileId: string,
  assembly: RobotAssembly,
): Record<string, MovementDocument> {
  const fullPath = path.join(REPO_ROOT, jsonRelPath);
  const raw = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as RawDefaultsFile;
  const speedLimits: Record<number, number> = {};
  for (const s of assembly.servos) {
    speedLimits[s.gpio_pin] = s.cal_180?.speed_percent ?? 80;
  }
  const asmSha = computeAssemblySha256(assembly);
  const out: Record<string, MovementDocument> = {};

  for (const [movId, rawSteps] of Object.entries(raw.movements)) {
    const steps: MovementStep[] = rawSteps.map((st) => ({
      moves: Object.fromEntries(Object.entries(st.moves).map(([k, v]) => [String(k), Number(v)])),
      speed: st.speed ?? 'M',
      per_servo_speeds: st.per_servo_speeds ?? {},
    }));
    const initialPoseDeg: Record<string, number> = {};
    for (const s of assembly.servos) {
      initialPoseDeg[String(s.gpio_pin)] = 0;
    }
    let durationMs = 0;
    try {
      const sched = compilePi0Schedule(steps, initialPoseDeg, speedLimits);
      durationMs = sched.length ? sched[sched.length - 1].end_ms : 0;
    } catch {
      durationMs = steps.length * 250;
    }

    const doc: MovementDocument = {
      id: movId,
      label: prettyLabel(movId),
      profile_id: profileId,
      origin: 'builtin',
      initial_pose_deg: initialPoseDeg,
      steps,
      velocity_segments: [],
      duration_ms: durationMs,
      evidence: {
        contract_checked: true,
        simulation_tested: false,
        simulation_passed: false,
        physically_validated: false,
        deployed: false,
        assembly_sha256: asmSha,
        movement_sha256: '',
      },
    };
    doc.evidence.movement_sha256 = computeMovementSha256(doc);
    out[movId] = doc;
  }
  return out;
}

export interface PresetBundle {
  profileId: string;
  robotType: 'spider' | 'humanoid';
  rootZ: number;
  assembly: RobotAssembly;
  movements: Record<string, MovementDocument>;
}

export function loadBuiltinPresets(): PresetBundle[] {
  const spiderAsm = buildPi0SpiderAssembly();
  const humanoidAsm = buildPi0HumanoidAssembly();
  return [
    {
      profileId: 'pi0_spider',
      robotType: 'spider',
      rootZ: 0.049,
      assembly: spiderAsm,
      movements: loadDefaultsMovements(
        'src/ninja_motion_lab/presets/pi0_spider/spider_defaults.json',
        'pi0_spider',
        spiderAsm,
      ),
    },
    {
      profileId: 'pi0_humanoid',
      robotType: 'humanoid',
      rootZ: 0.094,
      assembly: humanoidAsm,
      movements: loadDefaultsMovements(
        'src/ninja_motion_lab/presets/pi0_humanoid/humanoid_defaults.json',
        'pi0_humanoid',
        humanoidAsm,
      ),
    },
  ];
}

export function buildProfileSummary(
  profileId: string,
  robotType: 'spider' | 'humanoid' | 'tire' | 'custom',
  assembly: RobotAssembly,
  movements: MovementDocument[],
): ProfileSummary {
  const joints = assembly.servos.map((s) => ({
    name: s.joint_name,
    label: s.joint_name.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
    gpio_pin: s.gpio_pin,
    control_mode: (s.servo_model === 'mg90s_180' ? 'position' : 'velocity') as
      | 'position'
      | 'velocity',
  }));
  const builtinMovs = movements
    .filter((m) => m.origin === 'builtin')
    .map((m) => ({
      id: m.id,
      label: m.label,
      step_count: m.steps.length,
      origin: m.origin,
      evidence: m.evidence,
    }));

  return {
    id: profileId,
    name: assembly.name,
    robot_type: robotType,
    version: '1.0.0',
    joint_count: joints.length,
    confidence_label: 'Estimated model',
    joints,
    builtin_movement_count: builtinMovs.length,
    builtin_movements: builtinMovs,
  };
}

export interface ValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  assigned_gpios: number[];
}

export function validateAssemblyTree(assembly: RobotAssembly): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const assignedGpios: number[] = [];

  if (!assembly || !assembly.name?.trim()) {
    errors.push('Assembly name is required.');
  }

  const allIds = new Set<string>();
  const parentMap = new Map<string, string | null>();
  const primitives = assembly?.primitives ?? [];
  const servos = assembly?.servos ?? [];

  if (primitives.length + servos.length === 0) {
    errors.push('Assembly must contain at least one primitive or servo.');
  }

  for (const p of primitives) {
    if (!p.id?.trim()) errors.push('Primitive id cannot be empty.');
    if (allIds.has(p.id)) errors.push(`Duplicate part id: '${p.id}'.`);
    allIds.add(p.id);
    parentMap.set(p.id, p.parent_id ?? null);
    if (p.mesh_asset && (p.mesh_asset.includes('..') || p.mesh_asset.startsWith('/'))) {
      errors.push(`Unsafe mesh asset path on '${p.id}'.`);
    }
  }

  const usedGpios = new Set<number>();
  const usedJointNames = new Set<string>();
  for (const s of servos) {
    if (!s.id?.trim()) errors.push('Servo id cannot be empty.');
    if (allIds.has(s.id)) errors.push(`Duplicate part id: '${s.id}'.`);
    allIds.add(s.id);
    parentMap.set(s.id, s.parent_id ?? null);

    if (!ALLOWED_SERVO_GPIOS.has(s.gpio_pin)) {
      errors.push(`Servo '${s.id}' uses invalid GPIO ${s.gpio_pin}; allowed pins are 20–27.`);
    } else if (usedGpios.has(s.gpio_pin)) {
      errors.push(`Duplicate GPIO pin ${s.gpio_pin} on servo '${s.id}'.`);
    } else {
      usedGpios.add(s.gpio_pin);
      assignedGpios.push(s.gpio_pin);
    }

    if (usedJointNames.has(s.joint_name)) {
      errors.push(`Duplicate joint_name '${s.joint_name}'.`);
    }
    usedJointNames.add(s.joint_name);
  }

  for (const [id, pid] of parentMap.entries()) {
    if (pid !== null && !allIds.has(pid)) {
      errors.push(`Part '${id}' references unknown parent '${pid}'.`);
    }
  }

  // DFS cycle detection
  const state = new Map<string, 0 | 1 | 2>();
  const hasCycle = (id: string): boolean => {
    const st = state.get(id) ?? 0;
    if (st === 1) return true;
    if (st === 2) return false;
    state.set(id, 1);
    const pid = parentMap.get(id) ?? null;
    if (pid && allIds.has(pid) && hasCycle(pid)) return true;
    state.set(id, 2);
    return false;
  };
  for (const id of allIds) {
    if (hasCycle(id)) {
      errors.push(`Cycle detected in parent hierarchy involving '${id}'.`);
      break;
    }
  }

  if (servos.length === 0) {
    warnings.push('Assembly has no servos; it can be simulated passively but cannot animate joints.');
  }

  assignedGpios.sort((a, b) => a - b);
  return { valid: errors.length === 0, errors, warnings, assigned_gpios: assignedGpios };
}

export function validateMovementAgainstAssembly(
  mov: MovementDocument,
  assembly: RobotAssembly,
): void {
  const servoByPin = new Map<number, Servo>();
  for (const s of assembly.servos) {
    servoByPin.set(s.gpio_pin, s);
  }

  for (let i = 0; i < mov.steps.length; i++) {
    const step = mov.steps[i];
    for (const [pinStr, deg] of Object.entries(step.moves ?? {})) {
      const pin = Number(pinStr);
      const servo = servoByPin.get(pin);
      if (!servo) {
        throw new Error(`Step ${i + 1}: GPIO ${pin} is not present in assembly '${assembly.name}'.`);
      }
      if (servo.servo_model === 'mg90s_360') {
        throw new Error(`Step ${i + 1}: GPIO ${pin} is a 360° continuous servo; use velocity_segments.`);
      }
      const lo = servo.cal_180?.angle_min_deg ?? -90;
      const hi = servo.cal_180?.angle_max_deg ?? 90;
      if (!Number.isFinite(deg) || deg < lo || deg > hi) {
        throw new Error(`Step ${i + 1}: GPIO ${pin} angle ${deg}° outside [${lo}, ${hi}].`);
      }
    }
  }

  for (let i = 0; i < mov.velocity_segments.length; i++) {
    const seg = mov.velocity_segments[i];
    if (seg.duration_ms <= 0) {
      throw new Error(`Velocity segment ${i + 1}: duration_ms must be > 0.`);
    }
    for (const [pinStr, norm] of Object.entries(seg.pin_speeds_norm ?? {})) {
      const pin = Number(pinStr);
      const servo = servoByPin.get(pin);
      if (!servo) {
        throw new Error(`Velocity segment ${i + 1}: GPIO ${pin} is not in assembly.`);
      }
      if (servo.servo_model !== 'mg90s_360') {
        throw new Error(`Velocity segment ${i + 1}: GPIO ${pin} is not a 360° continuous servo.`);
      }
      if (!Number.isFinite(norm) || norm < -1 || norm > 1) {
        throw new Error(`Velocity segment ${i + 1}: GPIO ${pin} speed ${norm} outside [-1, 1].`);
      }
    }
  }
}

export function defaultEvidence(asmSha = '', movSha = ''): EvidenceState {
  return {
    contract_checked: true,
    simulation_tested: false,
    simulation_passed: false,
    physically_validated: false,
    deployed: false,
    assembly_sha256: asmSha,
    movement_sha256: movSha,
  };
}
