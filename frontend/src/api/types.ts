/**
 * Shared data models — mirror of the locked contract
 * (`api_and_ui_contract.md` §2). Keep field names byte-identical to the backend.
 */

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Rgba = [number, number, number, number];

export type PrimitiveKind = 'sphere' | 'capsule' | 'box' | 'cylinder';
export type ServoModel = 'mg90s_180' | 'mg90s_360';

export interface Primitive {
  id: string;
  kind: PrimitiveKind;
  parent_id: string | null;
  attach_site: string | null;
  pos_m: Vec3;
  quat_wxyz: Quat;
  /** sphere [r,0,0] · capsule/cylinder [r, half_len, 0] · box [hx, hy, hz] */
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

export type Part = Primitive | Servo;

export type ProfileId = 'pi0_spider' | 'pi0_humanoid' | 'custom_assembly';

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
  origin?: 'builtin' | 'custom';
  evidence?: EvidenceState;
}

export interface ProfileSummary {
  id: ProfileId | string;
  name: string;
  robot_type: string;
  version: string;
  joint_count: number;
  confidence_label: string;
  joints: ProfileJoint[];
  builtin_movement_count: number;
  builtin_movements: MovementRef[];
}

export interface GpioHeader {
  gpio: number;
  header: number;
}

export interface PresetsResponse {
  profiles: ProfileSummary[];
  servo_gpio_allowlist: GpioHeader[];
}

export interface PresetDetail {
  profile: ProfileSummary;
  assembly: RobotAssembly;
  movements: MovementRef[];
}

export interface EvidenceState {
  contract_checked: boolean;
  simulation_tested: boolean;
  simulation_passed?: boolean;
  physically_validated: boolean;
  deployed: boolean;
  assembly_sha256?: string;
  movement_sha256?: string;
}

export type Speed = 'S' | 'M' | 'F';

export interface MovementStep {
  moves: Record<string, number>;
  speed: Speed;
  per_servo_speeds: Record<string, Speed>;
}

export interface VelocitySegment {
  pin_speeds_norm: Record<string, number>;
  duration_ms: number;
}

export interface Movement {
  id: string;
  label: string;
  profile_id: string;
  initial_pose_deg: Record<string, number>;
  steps: MovementStep[];
  velocity_segments: VelocitySegment[];
  duration_ms?: number;
  evidence?: EvidenceState;
  status?: SimStatusSnapshot;
}

export type SimMode = 'pose_preview' | 'physics_run';
export type SimAction = 'play' | 'pause' | 'step' | 'cancel' | 'reset';

export interface SimJoint {
  name: string;
  label: string;
  gpio: number;
  control_mode?: 'position' | 'velocity';
  target_rad: number;
  observed_rad: number;
  target_vel_rad_s?: number;
  observed_vel_rad_s?: number;
  saturated: boolean;
}

export interface BodyPose {
  pos: Vec3;
  quat: Quat;
}

export interface SimStatusSnapshot {
  type?: 'sim_snapshot';
  profile_id: string;
  movement_id: string | null;
  mode: SimMode;
  state: string;
  sim_time_s: number;
  duration_s: number;
  wall_time_s: number;
  progress: number;
  base_pos_m: Vec3;
  base_quat_wxyz: Quat;
  tilt_rad: number;
  fell_over: boolean;
  rmse_rad: number;
  vel_rmse_rad_s?: number;
  max_error_rad: number;
  simulation_passed?: boolean;
  failure_reasons?: string[];
  saturated_actuators: string[];
  joints: SimJoint[];
  bodies: Record<string, BodyPose>;
  evidence: EvidenceState;
  logs: string[];
}

export interface HealthResponse {
  status: string;
  version: string;
  mujoco_version: string;
  project_name: string;
}

export interface ValidateResponse {
  valid: boolean;
  errors: string[];
  warnings: string[];
  assigned_gpios: number[];
}

export interface CompileResponse {
  ok: boolean;
  profile: ProfileSummary;
  assembly: RobotAssembly;
  xml: string;
  nbody: number;
  njnt: number;
  nu: number;
  status: SimStatusSnapshot;
}

export interface ExportPi0Response {
  ok: boolean;
  movement_id: string;
  pi0_json: string | null;
  pi0_py: string;
  servo_calibration_json?: string | null;
  manifest: Record<string, unknown>;
  warnings: string[];
}

export interface PackageImportResponse {
  ok: boolean;
  project_name: string;
  manifest: Record<string, unknown>;
  profile?: ProfileSummary;
  assembly: RobotAssembly;
  movements: Movement[];
  status?: SimStatusSnapshot;
}

export interface NewProjectResponse {
  ok: boolean;
  project_name: string;
  profiles: ProfileSummary[];
  status: SimStatusSnapshot;
}

export interface StagedBleItem {
  id: string;
  kind: 'physical_test' | 'save_action';
  profile_id: string;
  movement_id: string;
  action_name?: string | null;
  overwrite?: boolean;
  status: 'awaiting_human_confirmation' | 'approved' | 'rejected' | 'stopped';
  created_at: string;
}

export interface PinCheck {
  compatible: boolean;
  missing_pins: number[];
  collisions: number[];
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

export interface BleDevice {
  id: string;
  name: string;
  is_mock?: boolean;
  rssi?: number;
}

export interface ChatResponse {
  ok: boolean;
  reply: string;
  stock_pi0_note: string;
}
