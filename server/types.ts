export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Rgba = [number, number, number, number];

export type PrimitiveKind = 'sphere' | 'capsule' | 'box' | 'cylinder';
export type ServoModel = 'mg90s_180' | 'mg90s_360';
export type Speed = 'S' | 'M' | 'F';
export type SimMode = 'pose_preview' | 'physics_run';
export type SimState = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled' | 'error';

export interface Primitive {
  id: string;
  kind: PrimitiveKind;
  parent_id: string | null;
  attach_site: string | null;
  pos_m: Vec3;
  quat_wxyz: Quat;
  size_m: Vec3;
  mass_kg: number;
  rgba: Rgba;
  mesh_asset: string | null;
}

export interface Cal180 {
  angle_min_deg: number;
  angle_center_deg: number;
  angle_max_deg: number;
  pulse_min_us: number;
  pulse_center_us: number;
  pulse_max_us: number;
  speed_percent: number;
}

export interface Cal360 {
  stop_pulse_us: number;
  pulse_min_us: number;
  pulse_max_us: number;
  max_rad_s: number;
  spin_polarity: 1 | -1;
}

export interface Servo {
  id: string;
  joint_name: string;
  servo_model: ServoModel;
  gpio_pin: number;
  mounting_sign: 1 | -1;
  parent_id: string | null;
  attach_site: string | null;
  pos_m: Vec3;
  quat_wxyz: Quat;
  cal_180: Cal180 | null;
  cal_360: Cal360 | null;
}

export interface RobotAssembly {
  schema_version: 'nml.assembly/1.0';
  name: string;
  floating_base: boolean;
  primitives: Primitive[];
  servos: Servo[];
}

export interface EvidenceState {
  contract_checked: boolean;
  simulation_tested: boolean;
  simulation_passed: boolean;
  physically_validated: boolean;
  deployed: boolean;
  assembly_sha256: string;
  movement_sha256: string;
}

export interface MovementStep {
  moves: Record<string, number>;
  speed: Speed;
  per_servo_speeds: Record<string, Speed>;
}

export interface VelocitySegment {
  pin_speeds_norm: Record<string, number>;
  duration_ms: number;
}

export interface MovementDocument {
  id: string;
  label: string;
  profile_id: string;
  origin: 'builtin' | 'custom';
  initial_pose_deg: Record<string, number>;
  steps: MovementStep[];
  velocity_segments: VelocitySegment[];
  duration_ms: number;
  evidence: EvidenceState;
}

export interface ProfileJoint {
  name: string;
  label: string;
  gpio_pin: number;
  control_mode: 'position' | 'velocity';
}

export interface MovementRef {
  id: string;
  label: string;
  step_count: number;
  origin: 'builtin' | 'custom';
  evidence?: EvidenceState;
}

export interface ProfileSummary {
  id: string;
  name: string;
  robot_type: 'spider' | 'humanoid' | 'tire' | 'custom';
  version: string;
  joint_count: number;
  confidence_label: string;
  joints: ProfileJoint[];
  builtin_movement_count: number;
  builtin_movements: MovementRef[];
}

export interface BodyPose {
  pos: Vec3;
  quat: Quat;
}

export interface SimJoint {
  name: string;
  label: string;
  gpio: number;
  control_mode: 'position' | 'velocity';
  target_rad: number;
  observed_rad: number;
  target_vel_rad_s: number;
  observed_vel_rad_s: number;
  saturated: boolean;
}

export interface SimStatusSnapshot {
  type: 'sim_snapshot';
  profile_id: string;
  movement_id: string | null;
  mode: SimMode;
  state: SimState;
  sim_time_s: number;
  duration_s: number;
  wall_time_s: number;
  progress: number;
  base_pos_m: Vec3;
  base_quat_wxyz: Quat;
  tilt_rad: number;
  fell_over: boolean;
  rmse_rad: number;
  vel_rmse_rad_s: number;
  max_error_rad: number;
  simulation_passed: boolean;
  failure_reasons: string[];
  saturated_actuators: string[];
  joints: SimJoint[];
  bodies: Record<string, BodyPose>;
  evidence: EvidenceState;
  logs: string[];
}

export interface CompiledSegment {
  step_index: number;
  easing: string;
  start_ms: number;
  end_ms: number;
  start_angles_deg: Record<number, number>;
  per_pin_duration_s: Record<number, number>;
  moves: Record<number, number>;
  speed: Speed;
  per_servo_speeds: Record<number, Speed> | null;
}

export interface PinCheck {
  compatible: boolean;
  missing_pins: number[];
  collisions: number[];
}

export interface BleDevice {
  id: string;
  name: string;
  is_mock?: boolean;
  rssi?: number;
}

export interface BleStatus {
  mode: 'mock' | 'ble';
  connected: boolean;
  device_id: string | null;
  device_name: string | null;
  robot_info: Record<string, unknown> | null;
  pin_check: PinCheck;
  execution_status: string;
  logs: string[];
}

export interface StagedBleItem {
  id: string;
  kind: 'physical_test' | 'save_action';
  profile_id: string;
  movement_id: string;
  action_name: string | null;
  overwrite: boolean;
  status: 'awaiting_human_confirmation' | 'approved' | 'rejected' | 'stopped';
  created_at: string;
}

export const PI0_SERVO_GPIO_TO_HEADER: ReadonlyArray<{ gpio: number; header: number }> = [
  { gpio: 20, header: 38 },
  { gpio: 21, header: 40 },
  { gpio: 22, header: 15 },
  { gpio: 23, header: 16 },
  { gpio: 24, header: 18 },
  { gpio: 25, header: 22 },
  { gpio: 26, header: 37 },
  { gpio: 27, header: 13 },
];

export const ALLOWED_SERVO_GPIOS = new Set<number>(PI0_SERVO_GPIO_TO_HEADER.map((x) => x.gpio));

export const MG90S_HOUSING_HALF_M: Vec3 = [0.01125, 0.006, 0.01425];
export const MG90S_SHAFT_OFFSET_M: Vec3 = [0.0055, 0, 0.0155];
export const DEFAULT_CAL_180: Cal180 = {
  angle_min_deg: -90,
  angle_center_deg: 0,
  angle_max_deg: 90,
  pulse_min_us: 500,
  pulse_center_us: 1500,
  pulse_max_us: 2500,
  speed_percent: 80,
};
export const DEFAULT_CAL_360: Cal360 = {
  stop_pulse_us: 1500,
  pulse_min_us: 500,
  pulse_max_us: 2500,
  max_rad_s: 10.5,
  spin_polarity: 1,
};
