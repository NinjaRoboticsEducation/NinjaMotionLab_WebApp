import type {
  BleDevice,
  BleStatus,
  Movement,
  MovementRef,
  MovementStep,
  Primitive,
  PrimitiveKind,
  Quat,
  RobotAssembly,
  Servo,
  SimMode,
  SimStatusSnapshot,
  Vec3,
} from '../api/types';
import { DEFAULT_CAL_180, headerFor } from './assembly';
import { eulerDegToQuat, hexToRgba, mToMm, mmToM, round } from './units';

export type TutorialTrack = 'build' | 'movements' | 'physical_test';

export const DEMO_PROFILE_ID = 'demo_pi0_spider';
export const DEMO_SPIDER_DEVICE_ID = 'demo-ninja-spider';
export const DEMO_SPIDER_DEVICE_NAME = 'Ninja Spider';
export const DEMO_MOVEMENT_ID = 'demo_spider_wave';
export const DEMO_MOVEMENT_LABEL = 'Spider Wave Greeting';

export type TutorialTargetId =
  | 'build-tab'
  | 'movements-tab'
  | 'robot-name'
  | 'add-box'
  | 'add-capsule'
  | 'add-180-servo'
  | 'tool-select'
  | 'tool-move'
  | 'tool-rotate'
  | 'tool-scale'
  | 'tool-snap'
  | 'inspector'
  | 'parts-table'
  | 'save-compile'
  | 'right-tab'
  | 'mv-profile'
  | 'mv-movement-select'
  | 'mv-edit-keyframes'
  | 'mv-export-pi0'
  | 'mv-diag-pose'
  | 'mv-diag-result'
  | 'sim-mode-pose'
  | 'sim-mode-physics'
  | 'sim-play'
  | 'pt-review-run'
  | 'pt-scan'
  | 'pt-device'
  | 'pt-connect'
  | 'pt-mirror'
  | 'pt-run-robot'
  | 'pt-stop'
  | 'pt-save-action'
  | 'pt-chat'
  | 'pt-disconnect';

export interface SpiderLegBlueprint {
  tag: 'fl' | 'rl' | 'rr' | 'fr';
  label: string;
  hipGpio: number;
  hipHeader: number;
  hipName: string;
  hipId: string;
  femurId: string;
  footGpio: number;
  footHeader: number;
  footName: string;
  footId: string;
  tibiaId: string;
  sx: 1 | -1;
  sy: 1 | -1;
  yawDeg: number;
  hipPosMm: Vec3;
}

export const SPIDER_ROBOT_NAME = 'Pi0 Spider Custom';

export const SPIDER_CHASSIS_SPEC = {
  id: 'spider_chassis',
  kind: 'box' as const,
  widthMm: 72,
  depthMm: 72,
  heightMm: 36,
  size_m: [0.036, 0.036, 0.018] as Vec3,
  massG: 95,
  mass_kg: 0.095,
  colorHex: '#2e3642',
  rgba: [0.18, 0.21, 0.26, 1] as [number, number, number, number],
  posMm: [0, 0, 0] as Vec3,
};

export const SPIDER_TOP_SHELL_SPEC = {
  id: 'spider_top_shell',
  kind: 'box' as const,
  widthMm: 64,
  depthMm: 64,
  heightMm: 16,
  size_m: [0.032, 0.032, 0.008] as Vec3,
  massG: 25,
  mass_kg: 0.025,
  colorHex: '#297ac7',
  rgba: [0.16, 0.48, 0.78, 1] as [number, number, number, number],
  posMm: [0, 0, 22] as Vec3,
  siteSuffix: '_top',
};

export const SPIDER_FEMUR_SPEC = {
  kind: 'box' as const,
  widthMm: 36,
  depthMm: 16,
  heightMm: 12,
  size_m: [0.018, 0.008, 0.006] as Vec3,
  massG: 12,
  mass_kg: 0.012,
  colorHex: '#c2ccd9',
  rgba: [0.76, 0.8, 0.85, 1] as [number, number, number, number],
  posMm: [20, 0, 4] as Vec3,
};

export const SPIDER_FOOT_SERVO_SPEC = {
  posMm: [22, 0, -4] as Vec3,
  rotDeg: [90, 0, 0] as Vec3,
};

export const SPIDER_TIBIA_SPEC = {
  kind: 'capsule' as const,
  radiusMm: 7,
  lengthMm: 48,
  size_m: [0.007, 0.024, 0] as Vec3,
  massG: 14,
  mass_kg: 0.014,
  colorHex: '#3d8fe0',
  rgba: [0.24, 0.56, 0.88, 1] as [number, number, number, number],
  posMm: [12, -28, 0] as Vec3,
  rotDeg: [90, 0, 0] as Vec3,
};

export const SPIDER_LEGS: SpiderLegBlueprint[] = [
  {
    tag: 'fl',
    label: 'Front-Left',
    hipGpio: 25,
    hipHeader: headerFor(25) ?? 22,
    hipName: 'left_front_leg',
    hipId: 'servo_left_front_leg',
    femurId: 'femur_fl',
    footGpio: 24,
    footHeader: headerFor(24) ?? 18,
    footName: 'left_front_foot',
    footId: 'servo_left_front_foot',
    tibiaId: 'tibia_fl',
    sx: 1,
    sy: 1,
    yawDeg: 45,
    hipPosMm: [38, 38, -4],
  },
  {
    tag: 'rl',
    label: 'Rear-Left',
    hipGpio: 20,
    hipHeader: headerFor(20) ?? 38,
    hipName: 'left_rear_leg',
    hipId: 'servo_left_rear_leg',
    femurId: 'femur_rl',
    footGpio: 21,
    footHeader: headerFor(21) ?? 40,
    footName: 'left_rear_foot',
    footId: 'servo_left_rear_foot',
    tibiaId: 'tibia_rl',
    sx: -1,
    sy: 1,
    yawDeg: 135,
    hipPosMm: [-38, 38, -4],
  },
  {
    tag: 'rr',
    label: 'Rear-Right',
    hipGpio: 23,
    hipHeader: headerFor(23) ?? 16,
    hipName: 'right_rear_leg',
    hipId: 'servo_right_rear_leg',
    femurId: 'femur_rr',
    footGpio: 22,
    footHeader: headerFor(22) ?? 15,
    footName: 'right_rear_foot',
    footId: 'servo_right_rear_foot',
    tibiaId: 'tibia_rr',
    sx: -1,
    sy: -1,
    yawDeg: -135,
    hipPosMm: [-38, -38, -4],
  },
  {
    tag: 'fr',
    label: 'Front-Right',
    hipGpio: 27,
    hipHeader: headerFor(27) ?? 13,
    hipName: 'right_front_leg',
    hipId: 'servo_right_front_leg',
    femurId: 'femur_fr',
    footGpio: 26,
    footHeader: headerFor(26) ?? 37,
    footName: 'right_front_foot',
    footId: 'servo_right_front_foot',
    tibiaId: 'tibia_fr',
    sx: 1,
    sy: -1,
    yawDeg: -45,
    hipPosMm: [38, -38, -4],
  },
];

export interface TutorialEvalContext {
  assembly: RobotAssembly;
  selectedId: string | null;
  leftPanel: 'build' | 'movements' | null;
  rightOpen: boolean;
  profileId: string;
  compiledOk: boolean;
  inspectedTool: boolean;
  /* Movements & Simulation state */
  simMode: SimMode;
  snapshot: SimStatusSnapshot | null;
  movements: MovementRef[];
  movementId: string | null;
  previewTargets: Record<string, number>;
  modalType: string | null;
  diagTab: 'pose' | 'result';
  mvPoseTested: boolean;
  mvPreviewPlayed: boolean;
  mvPhysicsPlayed: boolean;
  mvExportOpened: boolean;
  /* Physical Test & BLE state */
  bleStatus: BleStatus | null;
  bleDevices: BleDevice[];
  bleDeviceId: string;
  bleMirror: boolean;
  bleChatCount: number;
  ptReviewed: boolean;
  ptMirrorSent: boolean;
  ptRunDone: boolean;
  ptStopDone: boolean;
  ptSavedAction: boolean;
  ptChatSent: boolean;
  ptDisconnected: boolean;
}

export interface PrimitiveModalPrefill {
  kind: PrimitiveKind;
  label: string;
  name: string;
  dims: Record<string, number>;
  weightG: number;
  colorHex: string;
}

export interface ServoModalPrefill {
  model: 'mg90s_180';
  label: string;
  jointName: string;
  gpio: number;
  sign: 1 | -1;
}

export interface SnapModalPrefill {
  label: string;
  childId: string;
  parentId: string;
  site: string;
}

export interface InspectorTargetPrefill {
  partId: string;
  label: string;
  posMm: Vec3;
  rotDeg: Vec3;
}

export interface KeyframeModalPrefill {
  id: string;
  label: string;
  steps: MovementStep[];
}

export interface TutorialModalGuidance {
  primitive?: PrimitiveModalPrefill;
  servo?: ServoModalPrefill;
  snap?: SnapModalPrefill;
  inspector?: InspectorTargetPrefill;
  keyframe?: KeyframeModalPrefill;
}

export interface TutorialSubCheck {
  id: string;
  label: string;
  done: boolean;
}

export interface TutorialRunActions {
  getAssembly: () => RobotAssembly;
  openBuild: () => void;
  openMovements: () => void;
  openRight: () => void;
  setTool: (tool: 'select' | 'move' | 'rotate' | 'scale') => void;
  setName: (name: string) => void;
  select: (id: string | null) => void;
  addPrimitive: (spec: {
    name: string;
    kind: PrimitiveKind;
    size_m: Vec3;
    mass_kg: number;
    rgba: [number, number, number, number];
  }) => string;
  addServo: (spec: {
    servo_model: 'mg90s_180' | 'mg90s_360';
    gpio_pin: number;
    joint_name: string;
    mounting_sign: 1 | -1;
    cal_180?: typeof DEFAULT_CAL_180;
  }) => string;
  snapTo: (childId: string, parentId: string, site: string) => void;
  updatePart: (id: string, patch: { pos_m?: Vec3; quat_wxyz?: Quat }) => void;
  markInspected: () => void;
  compileAndOpenSim: () => Promise<boolean>;
  /* Movements & Simulation helpers */
  setDiagTab: (tab: 'pose' | 'result') => void;
  previewPose: (targets: Record<string, number>) => Promise<void>;
  openKeyframesModal: () => void;
  openExportModal: () => void;
  closeModal: () => void;
  saveDemoWaveMovement: () => Promise<boolean>;
  runSimMode: (mode: SimMode) => Promise<boolean>;
  markMvPoseTested: () => void;
  markMvPreviewPlayed: () => void;
  markMvPhysicsPlayed: () => void;
  markMvExportOpened: () => void;
  /* Physical Test helpers */
  reviewPassingRun: () => Promise<void>;
  scanDemoBle: () => Promise<void>;
  connectDemoSpider: () => Promise<boolean>;
  mirrorDemoPose: () => Promise<void>;
  runDemoOnRobot: () => Promise<boolean>;
  stopDemoRobot: () => Promise<void>;
  saveAndChatDemoRobot: () => Promise<void>;
  disconnectDemoRobot: () => Promise<void>;
  pause?: (ms: number) => Promise<void>;
  toast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export interface TutorialStepDef {
  id: string;
  phase: string;
  title: string;
  featureLabel: string;
  instruction: string;
  whyItMatters: string;
  runButtonLabel: string;
  specs: { label: string; value: string }[];
  getSubChecks: (ctx: TutorialEvalContext) => TutorialSubCheck[];
  isComplete: (ctx: TutorialEvalContext) => boolean;
  getActiveTarget: (ctx: TutorialEvalContext) => TutorialTargetId | null;
  getGuidance: (ctx: TutorialEvalContext) => TutorialModalGuidance;
  run: (actions: TutorialRunActions) => Promise<void> | void;
}

/* ---- Lookup helpers that stay resilient if user enters custom part IDs --- */

export function findChassis(assembly: RobotAssembly): Primitive | undefined {
  return (
    assembly.primitives.find((p) => p.id === SPIDER_CHASSIS_SPEC.id) ??
    assembly.primitives.find((p) => p.kind === 'box' && p.parent_id === null)
  );
}

export function findTopShell(assembly: RobotAssembly): Primitive | undefined {
  const chassis = findChassis(assembly);
  return (
    assembly.primitives.find((p) => p.id === SPIDER_TOP_SHELL_SPEC.id) ??
    assembly.primitives.find(
      (p) =>
        p.kind === 'box' &&
        p.id !== chassis?.id &&
        (p.parent_id === chassis?.id || p.parent_id === null) &&
        !p.id.startsWith('femur_'),
    )
  );
}

export function findServoByGpio(assembly: RobotAssembly, gpio: number): Servo | undefined {
  return assembly.servos.find((s) => s.gpio_pin === gpio);
}

export function findFemurForLeg(assembly: RobotAssembly, leg: SpiderLegBlueprint): Primitive | undefined {
  const hip = findServoByGpio(assembly, leg.hipGpio);
  return (
    assembly.primitives.find((p) => p.id === leg.femurId) ??
    (hip ? assembly.primitives.find((p) => p.kind === 'box' && p.parent_id === hip.id) : undefined)
  );
}

export function findTibiaForLeg(assembly: RobotAssembly, leg: SpiderLegBlueprint): Primitive | undefined {
  const foot = findServoByGpio(assembly, leg.footGpio);
  return (
    assembly.primitives.find((p) => p.id === leg.tibiaId) ??
    (foot ? assembly.primitives.find((p) => p.kind === 'capsule' && p.parent_id === foot.id) : undefined)
  );
}

function posApprox(posM: Vec3, targetMm: Vec3, tolMm = 3.5): boolean {
  return (
    Math.abs(mToMm(posM[0]) - targetMm[0]) <= tolMm &&
    Math.abs(mToMm(posM[1]) - targetMm[1]) <= tolMm &&
    Math.abs(mToMm(posM[2]) - targetMm[2]) <= tolMm
  );
}

function ensureChassis(actions: TutorialRunActions): string {
  const existing = findChassis(actions.getAssembly());
  if (existing) {
    actions.updatePart(existing.id, { pos_m: [0, 0, 0], quat_wxyz: [1, 0, 0, 0] });
    actions.select(existing.id);
    return existing.id;
  }
  const id = actions.addPrimitive({
    name: SPIDER_CHASSIS_SPEC.id,
    kind: 'box',
    size_m: SPIDER_CHASSIS_SPEC.size_m,
    mass_kg: SPIDER_CHASSIS_SPEC.mass_kg,
    rgba: SPIDER_CHASSIS_SPEC.rgba,
  });
  actions.updatePart(id, { pos_m: [0, 0, 0], quat_wxyz: [1, 0, 0, 0] });
  actions.select(id);
  return id;
}

function ensureTopShell(actions: TutorialRunActions): string {
  const chassisId = ensureChassis(actions);
  const existing = findTopShell(actions.getAssembly());
  const id =
    existing?.id ??
    actions.addPrimitive({
      name: SPIDER_TOP_SHELL_SPEC.id,
      kind: 'box',
      size_m: SPIDER_TOP_SHELL_SPEC.size_m,
      mass_kg: SPIDER_TOP_SHELL_SPEC.mass_kg,
      rgba: SPIDER_TOP_SHELL_SPEC.rgba,
    });
  actions.snapTo(id, chassisId, `${chassisId}_top`);
  actions.updatePart(id, {
    pos_m: SPIDER_TOP_SHELL_SPEC.posMm.map(mmToM) as Vec3,
    quat_wxyz: [1, 0, 0, 0],
  });
  actions.select(id);
  return id;
}

function ensureLegHip(actions: TutorialRunActions, leg: SpiderLegBlueprint): string {
  const chassisId = ensureChassis(actions);
  const existing = findServoByGpio(actions.getAssembly(), leg.hipGpio);
  const id =
    existing?.id ??
    actions.addServo({
      servo_model: 'mg90s_180',
      gpio_pin: leg.hipGpio,
      joint_name: leg.hipName,
      mounting_sign: 1,
      cal_180: { ...DEFAULT_CAL_180 },
    });
  actions.snapTo(id, chassisId, `${chassisId}_center`);
  actions.updatePart(id, {
    pos_m: leg.hipPosMm.map(mmToM) as Vec3,
    quat_wxyz: eulerDegToQuat([0, 0, leg.yawDeg]),
  });
  actions.select(id);
  return id;
}

function ensureLegFemur(actions: TutorialRunActions, leg: SpiderLegBlueprint): string {
  const hipId = ensureLegHip(actions, leg);
  const existing = findFemurForLeg(actions.getAssembly(), leg);
  const id =
    existing?.id ??
    actions.addPrimitive({
      name: leg.femurId,
      kind: 'box',
      size_m: SPIDER_FEMUR_SPEC.size_m,
      mass_kg: SPIDER_FEMUR_SPEC.mass_kg,
      rgba: SPIDER_FEMUR_SPEC.rgba,
    });
  actions.snapTo(id, hipId, `${hipId}_horn_mount`);
  actions.updatePart(id, {
    pos_m: SPIDER_FEMUR_SPEC.posMm.map(mmToM) as Vec3,
    quat_wxyz: [1, 0, 0, 0],
  });
  actions.select(id);
  return id;
}

function ensureLegFootServo(actions: TutorialRunActions, leg: SpiderLegBlueprint): string {
  const femurId = ensureLegFemur(actions, leg);
  const existing = findServoByGpio(actions.getAssembly(), leg.footGpio);
  const id =
    existing?.id ??
    actions.addServo({
      servo_model: 'mg90s_180',
      gpio_pin: leg.footGpio,
      joint_name: leg.footName,
      mounting_sign: 1,
      cal_180: { ...DEFAULT_CAL_180 },
    });
  actions.snapTo(id, femurId, `${femurId}_right`);
  actions.updatePart(id, {
    pos_m: SPIDER_FOOT_SERVO_SPEC.posMm.map(mmToM) as Vec3,
    quat_wxyz: eulerDegToQuat(SPIDER_FOOT_SERVO_SPEC.rotDeg),
  });
  actions.select(id);
  return id;
}

function ensureLegTibia(actions: TutorialRunActions, leg: SpiderLegBlueprint): string {
  const footId = ensureLegFootServo(actions, leg);
  const existing = findTibiaForLeg(actions.getAssembly(), leg);
  const id =
    existing?.id ??
    actions.addPrimitive({
      name: leg.tibiaId,
      kind: 'capsule',
      size_m: SPIDER_TIBIA_SPEC.size_m,
      mass_kg: SPIDER_TIBIA_SPEC.mass_kg,
      rgba: SPIDER_TIBIA_SPEC.rgba,
    });
  actions.snapTo(id, footId, `${footId}_horn_mount`);
  actions.updatePart(id, {
    pos_m: SPIDER_TIBIA_SPEC.posMm.map(mmToM) as Vec3,
    quat_wxyz: eulerDegToQuat(SPIDER_TIBIA_SPEC.rotDeg),
  });
  actions.select(id);
  return id;
}

function buildFullLegStep(leg: SpiderLegBlueprint, stepId: string): TutorialStepDef {
  return {
    id: stepId,
    phase: 'Legs 2–4',
    title: `Build ${leg.label} Leg (GPIO ${leg.hipGpio} & ${leg.footGpio})`,
    featureLabel: 'Add 180° Servo + Box + Capsule + Snap To',
    instruction: `Construct the ${leg.label} 2-DOF leg chain at (${leg.hipPosMm[0]}, ${leg.hipPosMm[1]}, ${leg.hipPosMm[2]}) mm with yaw ${leg.yawDeg}°: mount ${leg.hipName} (GPIO ${leg.hipGpio}) → ${leg.femurId} → ${leg.footName} (GPIO ${leg.footGpio}) → ${leg.tibiaId}. Build it piece-by-piece with the modals or click below to run the 4-part sub-assembly live.`,
    whyItMatters: `Mirrored quadruped legs share identical local femur/foot/tibia geometry — only the hip corner coordinates and Z-yaw (${leg.yawDeg}°) change, paired with unique Raspberry Pi Zero BCM pins (GPIO ${leg.hipGpio} & ${leg.footGpio}).`,
    runButtonLabel: `Build ${leg.label} Leg`,
    specs: [
      { label: 'Hip Servo', value: `${leg.hipName} · GPIO ${leg.hipGpio} (Hdr #${leg.hipHeader})` },
      { label: 'Hip Pose', value: `(${leg.hipPosMm.join(', ')}) mm · Yaw ${leg.yawDeg}°` },
      { label: 'Foot Servo', value: `${leg.footName} · GPIO ${leg.footGpio} (Hdr #${leg.footHeader})` },
      { label: 'Links', value: `${leg.femurId} (Box) + ${leg.tibiaId} (Capsule)` },
    ],
    getSubChecks: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, leg.hipGpio);
      const femur = findFemurForLeg(assembly, leg);
      const foot = findServoByGpio(assembly, leg.footGpio);
      const tibia = findTibiaForLeg(assembly, leg);
      return [
        {
          id: `${leg.tag}-hip`,
          label: `Hip ${leg.hipName} (GPIO ${leg.hipGpio}) snapped to chassis`,
          done: Boolean(hip && chassis && hip.parent_id === chassis.id),
        },
        {
          id: `${leg.tag}-femur`,
          label: `Femur ${leg.femurId} snapped to hip horn_mount`,
          done: Boolean(femur && hip && femur.parent_id === hip.id && femur.attach_site?.endsWith('_horn_mount')),
        },
        {
          id: `${leg.tag}-foot`,
          label: `Foot ${leg.footName} (GPIO ${leg.footGpio}) snapped to femur`,
          done: Boolean(foot && femur && foot.parent_id === femur.id),
        },
        {
          id: `${leg.tag}-tibia`,
          label: `Tibia ${leg.tibiaId} snapped to foot horn_mount`,
          done: Boolean(tibia && foot && tibia.parent_id === foot.id && tibia.attach_site?.endsWith('_horn_mount')),
        },
      ];
    },
    isComplete(ctx) {
      return this.getSubChecks(ctx).every((c) => c.done);
    },
    getActiveTarget: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, leg.hipGpio);
      if (!hip) return 'add-180-servo';
      if (chassis && hip.parent_id !== chassis.id) return 'tool-snap';
      const femur = findFemurForLeg(assembly, leg);
      if (!femur) return 'add-box';
      if (femur.parent_id !== hip.id) return 'tool-snap';
      const foot = findServoByGpio(assembly, leg.footGpio);
      if (!foot) return 'add-180-servo';
      if (foot.parent_id !== femur.id) return 'tool-snap';
      const tibia = findTibiaForLeg(assembly, leg);
      if (!tibia) return 'add-capsule';
      if (tibia.parent_id !== foot.id) return 'tool-snap';
      return null;
    },
    getGuidance: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, leg.hipGpio);
      const femur = findFemurForLeg(assembly, leg);
      const foot = findServoByGpio(assembly, leg.footGpio);
      const tibia = findTibiaForLeg(assembly, leg);
      const guidance: TutorialModalGuidance = {};

      if (!hip) {
        guidance.servo = {
          model: 'mg90s_180',
          label: `${leg.label} Hip Servo`,
          jointName: leg.hipName,
          gpio: leg.hipGpio,
          sign: 1,
        };
      } else if (!foot) {
        guidance.servo = {
          model: 'mg90s_180',
          label: `${leg.label} Foot Servo`,
          jointName: leg.footName,
          gpio: leg.footGpio,
          sign: 1,
        };
      }

      if (!femur) {
        guidance.primitive = {
          kind: 'box',
          label: `${leg.label} Femur`,
          name: leg.femurId,
          dims: {
            width: SPIDER_FEMUR_SPEC.widthMm,
            depth: SPIDER_FEMUR_SPEC.depthMm,
            height: SPIDER_FEMUR_SPEC.heightMm,
          },
          weightG: SPIDER_FEMUR_SPEC.massG,
          colorHex: SPIDER_FEMUR_SPEC.colorHex,
        };
      } else if (!tibia) {
        guidance.primitive = {
          kind: 'capsule',
          label: `${leg.label} Tibia`,
          name: leg.tibiaId,
          dims: { radius: SPIDER_TIBIA_SPEC.radiusMm, length: SPIDER_TIBIA_SPEC.lengthMm },
          weightG: SPIDER_TIBIA_SPEC.massG,
          colorHex: SPIDER_TIBIA_SPEC.colorHex,
        };
      }

      if (hip && chassis && hip.parent_id !== chassis.id) {
        guidance.snap = {
          label: `Snap ${leg.hipName} to chassis`,
          childId: hip.id,
          parentId: chassis.id,
          site: `${chassis.id}_center`,
        };
      } else if (femur && hip && femur.parent_id !== hip.id) {
        guidance.snap = {
          label: `Snap ${femur.id} to hip horn_mount`,
          childId: femur.id,
          parentId: hip.id,
          site: `${hip.id}_horn_mount`,
        };
      } else if (foot && femur && foot.parent_id !== femur.id) {
        guidance.snap = {
          label: `Snap ${leg.footName} to femur`,
          childId: foot.id,
          parentId: femur.id,
          site: `${femur.id}_right`,
        };
      } else if (tibia && foot && tibia.parent_id !== foot.id) {
        guidance.snap = {
          label: `Snap ${tibia.id} to foot horn_mount`,
          childId: tibia.id,
          parentId: foot.id,
          site: `${foot.id}_horn_mount`,
        };
      }

      if (hip && chassis && hip.parent_id === chassis.id && !posApprox(hip.pos_m, leg.hipPosMm)) {
        guidance.inspector = {
          partId: hip.id,
          label: `Position ${leg.label} Hip`,
          posMm: leg.hipPosMm,
          rotDeg: [0, 0, leg.yawDeg],
        };
      } else if (tibia && foot && tibia.parent_id === foot.id && !posApprox(tibia.pos_m, SPIDER_TIBIA_SPEC.posMm)) {
        guidance.inspector = {
          partId: tibia.id,
          label: `Position ${leg.label} Tibia`,
          posMm: SPIDER_TIBIA_SPEC.posMm,
          rotDeg: SPIDER_TIBIA_SPEC.rotDeg,
        };
      }

      return guidance;
    },
    async run(actions) {
      actions.openBuild();
      ensureLegHip(actions, leg);
      if (actions.pause) await actions.pause(240);
      ensureLegFemur(actions, leg);
      if (actions.pause) await actions.pause(240);
      ensureLegFootServo(actions, leg);
      if (actions.pause) await actions.pause(240);
      ensureLegTibia(actions, leg);
      actions.setTool('select');
      actions.toast(
        `${leg.label} leg assembled (GPIO ${leg.hipGpio} + ${leg.footGpio})`,
        'success',
      );
    },
  };
}

const FL = SPIDER_LEGS[0];
const RL = SPIDER_LEGS[1];
const RR = SPIDER_LEGS[2];
const FR = SPIDER_LEGS[3];

export const SPIDER_TUTORIAL_STEPS: TutorialStepDef[] = [
  /* 1. Start Fresh & Name */
  {
    id: 'start_and_name',
    phase: 'Setup',
    title: 'Name Your Custom Pi0 Spider',
    featureLabel: 'Build Drawer + Robot Name',
    instruction: `Enter a Robot Name in the Build panel (recommended: "${SPIDER_ROBOT_NAME}"). This name identifies your compiled robot across Simulation, Movements, and Pi0 export bundles.`,
    whyItMatters:
      'Whenever the Build drawer is open and simulation is idle, the 3D viewport enters live CAD edit mode with a 20 mm minor / 100 mm major studio floor grid.',
    runButtonLabel: 'Set Robot Name',
    specs: [
      { label: 'Robot Name', value: SPIDER_ROBOT_NAME },
      { label: 'Target Config', value: '8 × MG90S 180° Servos · 4 Legs' },
    ],
    getSubChecks: ({ leftPanel, assembly }) => [
      { id: 'open-build', label: 'Build drawer open', done: leftPanel === 'build' },
      { id: 'name-set', label: 'Robot Name entered', done: assembly.name.trim().length > 0 },
    ],
    isComplete: ({ leftPanel, assembly }) => leftPanel === 'build' && assembly.name.trim().length > 0,
    getActiveTarget: ({ leftPanel }) => (leftPanel === 'build' ? 'robot-name' : 'build-tab'),
    getGuidance: () => ({}),
    run(actions) {
      actions.openBuild();
      actions.setName(SPIDER_ROBOT_NAME);
      actions.setTool('select');
      actions.toast(`Named robot "${SPIDER_ROBOT_NAME}"`, 'info');
    },
  },

  /* 2. Main Chassis Box */
  {
    id: 'add_chassis',
    phase: 'Chassis',
    title: 'Add the Main Chassis Box',
    featureLabel: 'Add Part → Box + Inspector',
    instruction:
      'Click the Box tile under Add Part to create the root chassis (72 × 72 × 36 mm, 95 g, dark slate). In the modal you can type the values or click "Fill Tutorial Specs".',
    whyItMatters:
      'The first unparented primitive becomes the robot’s floating root body. All 4 hip servos and the top electronics shell attach to this central frame.',
    runButtonLabel: 'Add Chassis Box',
    specs: [
      { label: 'Part ID', value: SPIDER_CHASSIS_SPEC.id },
      { label: 'Dimensions', value: '72 × 72 × 36 mm' },
      { label: 'Weight', value: '95 g' },
      { label: 'Origin', value: '(0, 0, 0) mm · Root body' },
    ],
    getSubChecks: ({ assembly }) => {
      const chassis = findChassis(assembly);
      return [
        { id: 'chassis-created', label: 'Root chassis box created', done: Boolean(chassis) },
        {
          id: 'chassis-size',
          label: 'Sized to ~72 × 72 × 36 mm',
          done: Boolean(
            chassis &&
              Math.abs(mToMm(chassis.size_m[0]) * 2 - 72) <= 4 &&
              Math.abs(mToMm(chassis.size_m[1]) * 2 - 72) <= 4,
          ),
        },
      ];
    },
    isComplete: ({ assembly }) => Boolean(findChassis(assembly)),
    getActiveTarget: ({ assembly }) => (findChassis(assembly) ? 'inspector' : 'add-box'),
    getGuidance: ({ assembly }) => {
      const chassis = findChassis(assembly);
      return {
        primitive: {
          kind: 'box',
          label: 'Spider Main Chassis',
          name: SPIDER_CHASSIS_SPEC.id,
          dims: {
            width: SPIDER_CHASSIS_SPEC.widthMm,
            depth: SPIDER_CHASSIS_SPEC.depthMm,
            height: SPIDER_CHASSIS_SPEC.heightMm,
          },
          weightG: SPIDER_CHASSIS_SPEC.massG,
          colorHex: SPIDER_CHASSIS_SPEC.colorHex,
        },
        inspector: chassis
          ? {
              partId: chassis.id,
              label: 'Center Chassis at Origin',
              posMm: SPIDER_CHASSIS_SPEC.posMm,
              rotDeg: [0, 0, 0],
            }
          : undefined,
      };
    },
    run(actions) {
      actions.openBuild();
      ensureChassis(actions);
      actions.setTool('select');
      actions.toast('Added root chassis (72 × 72 × 36 mm, 95 g)', 'success');
    },
  },

  /* 3. Top Shell + Snap To */
  {
    id: 'add_top_shell',
    phase: 'Chassis',
    title: 'Add & Snap the Top Shell',
    featureLabel: 'Add Box + Snap To + Parts Hierarchy',
    instruction:
      'Add a second Box for the Pi0 top electronics cover (64 × 64 × 16 mm, 25 g, Ninja Blue), then click Snap To under Edit Part to attach it to the chassis top site.',
    whyItMatters:
      'Snap To builds the kinematic parent-child tree. Selected parts reveal blue snap-site dots in 3D, and the Parts table updates the Parent column immediately.',
    runButtonLabel: 'Add & Snap Top Shell',
    specs: [
      { label: 'Part ID', value: SPIDER_TOP_SHELL_SPEC.id },
      { label: 'Dimensions', value: '64 × 64 × 16 mm · 25 g' },
      { label: 'Snap Parent', value: 'spider_chassis → top' },
      { label: 'Local Pos', value: '(0, 0, 22) mm' },
    ],
    getSubChecks: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const shell = findTopShell(assembly);
      return [
        { id: 'shell-added', label: 'Top shell box created', done: Boolean(shell) },
        {
          id: 'shell-snapped',
          label: 'Snapped to chassis top site',
          done: Boolean(shell && chassis && shell.parent_id === chassis.id),
        },
      ];
    },
    isComplete: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const shell = findTopShell(assembly);
      return Boolean(shell && chassis && shell.parent_id === chassis.id);
    },
    getActiveTarget: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const shell = findTopShell(assembly);
      if (!shell) return 'add-box';
      if (!chassis || shell.parent_id !== chassis.id) return 'tool-snap';
      return 'inspector';
    },
    getGuidance: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const shell = findTopShell(assembly);
      return {
        primitive: !shell
          ? {
              kind: 'box',
              label: 'Pi0 Top Shell',
              name: SPIDER_TOP_SHELL_SPEC.id,
              dims: {
                width: SPIDER_TOP_SHELL_SPEC.widthMm,
                depth: SPIDER_TOP_SHELL_SPEC.depthMm,
                height: SPIDER_TOP_SHELL_SPEC.heightMm,
              },
              weightG: SPIDER_TOP_SHELL_SPEC.massG,
              colorHex: SPIDER_TOP_SHELL_SPEC.colorHex,
            }
          : undefined,
        snap:
          shell && chassis && shell.parent_id !== chassis.id
            ? {
                label: 'Snap top shell onto chassis',
                childId: shell.id,
                parentId: chassis.id,
                site: `${chassis.id}_top`,
              }
            : undefined,
        inspector: shell
          ? {
              partId: shell.id,
              label: 'Set Top Shell Z-Offset',
              posMm: SPIDER_TOP_SHELL_SPEC.posMm,
              rotDeg: [0, 0, 0],
            }
          : undefined,
      };
    },
    run(actions) {
      actions.openBuild();
      ensureTopShell(actions);
      actions.setTool('move');
      actions.toast('Snapped spider_top_shell onto spider_chassis (top)', 'success');
    },
  },

  /* 4. Leg 1 (FL) — Hip Servo */
  {
    id: 'fl_hip_servo',
    phase: 'Leg 1 (FL)',
    title: 'Mount Front-Left Hip Servo (GPIO 25)',
    featureLabel: 'Add 180° Servo + GPIO 20–27 + Rotate',
    instruction:
      'Click 180° Servo under Add Part, name the joint "left_front_leg", assign BCM GPIO 25 (Header #22), snap it to the chassis, and place it at (+38, +38, -4) mm with +45° yaw.',
    whyItMatters:
      'MotionLab enforces the Pi0 Servo GPIO 20–27 allowlist automatically — protecting the buzzer (GPIO 18) and display pins (DC 14 / RST 15 / BLK 12) from accidental wiring conflicts.',
    runButtonLabel: 'Mount FL Hip Servo',
    specs: [
      { label: 'Joint / Pin', value: 'left_front_leg · GPIO 25 (Hdr #22)' },
      { label: 'Actuator', value: 'MG90S 180° (−90°…+90°, 500–2500 µs)' },
      { label: 'Snap Parent', value: 'spider_chassis → center' },
      { label: 'Position / Yaw', value: '(+38, +38, −4) mm · Z = +45°' },
    ],
    getSubChecks: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, FL.hipGpio);
      return [
        { id: 'fl-hip-add', label: '180° Servo created on GPIO 25', done: Boolean(hip) },
        {
          id: 'fl-hip-snap',
          label: 'Snapped to chassis',
          done: Boolean(hip && chassis && hip.parent_id === chassis.id),
        },
        {
          id: 'fl-hip-pose',
          label: 'Placed at (+38, +38, −4) mm · +45°',
          done: Boolean(hip && posApprox(hip.pos_m, FL.hipPosMm)),
        },
      ];
    },
    isComplete: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, FL.hipGpio);
      return Boolean(hip && chassis && hip.parent_id === chassis.id);
    },
    getActiveTarget: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, FL.hipGpio);
      if (!hip) return 'add-180-servo';
      if (!chassis || hip.parent_id !== chassis.id) return 'tool-snap';
      if (!posApprox(hip.pos_m, FL.hipPosMm)) return 'inspector';
      return 'tool-rotate';
    },
    getGuidance: ({ assembly }) => {
      const chassis = findChassis(assembly);
      const hip = findServoByGpio(assembly, FL.hipGpio);
      return {
        servo: !hip
          ? {
              model: 'mg90s_180',
              label: 'Front-Left Hip Servo',
              jointName: FL.hipName,
              gpio: FL.hipGpio,
              sign: 1,
            }
          : undefined,
        snap:
          hip && chassis && hip.parent_id !== chassis.id
            ? {
                label: 'Snap FL hip servo to chassis',
                childId: hip.id,
                parentId: chassis.id,
                site: `${chassis.id}_center`,
              }
            : undefined,
        inspector: hip
          ? {
              partId: hip.id,
              label: 'Place FL Hip at Front-Left Corner (+45°)',
              posMm: FL.hipPosMm,
              rotDeg: [0, 0, FL.yawDeg],
            }
          : undefined,
      };
    },
    run(actions) {
      actions.openBuild();
      ensureLegHip(actions, FL);
      actions.setTool('rotate');
      actions.toast('Mounted left_front_leg on GPIO 25 at +45°', 'success');
    },
  },

  /* 5. Leg 1 (FL) — Femur Box on horn_mount */
  {
    id: 'fl_femur',
    phase: 'Leg 1 (FL)',
    title: 'Attach Front-Left Femur to Servo Horn',
    featureLabel: 'Add Box + Snap To horn_mount',
    instruction:
      'Add a Box primitive named "femur_fl" (36 × 16 × 12 mm, 12 g), then use Snap To and pick the hip servo’s "horn_mount" site so the femur rotates with the shaft.',
    whyItMatters:
      'Every servo exposes a special "horn_mount" site on its rotating output shaft (+6 mm offset). Parts attached to horn_mount pivot dynamically when the servo is driven!',
    runButtonLabel: 'Attach FL Femur',
    specs: [
      { label: 'Part ID', value: FL.femurId },
      { label: 'Dimensions', value: '36 × 16 × 12 mm · 12 g' },
      { label: 'Snap Target', value: `${FL.hipId} → horn_mount` },
      { label: 'Local Pos', value: '(20, 0, 4) mm' },
    ],
    getSubChecks: ({ assembly }) => {
      const hip = findServoByGpio(assembly, FL.hipGpio);
      const femur = findFemurForLeg(assembly, FL);
      return [
        { id: 'fl-femur-add', label: 'Femur box created', done: Boolean(femur) },
        {
          id: 'fl-femur-horn',
          label: 'Snapped to hip servo horn_mount',
          done: Boolean(femur && hip && femur.parent_id === hip.id && femur.attach_site?.endsWith('_horn_mount')),
        },
      ];
    },
    isComplete: ({ assembly }) => {
      const hip = findServoByGpio(assembly, FL.hipGpio);
      const femur = findFemurForLeg(assembly, FL);
      return Boolean(femur && hip && femur.parent_id === hip.id && femur.attach_site?.endsWith('_horn_mount'));
    },
    getActiveTarget: ({ assembly }) => {
      const hip = findServoByGpio(assembly, FL.hipGpio);
      const femur = findFemurForLeg(assembly, FL);
      if (!femur) return 'add-box';
      if (!hip || femur.parent_id !== hip.id) return 'tool-snap';
      return 'inspector';
    },
    getGuidance: ({ assembly }) => {
      const hip = findServoByGpio(assembly, FL.hipGpio);
      const femur = findFemurForLeg(assembly, FL);
      return {
        primitive: !femur
          ? {
              kind: 'box',
              label: 'Front-Left Femur Link',
              name: FL.femurId,
              dims: {
                width: SPIDER_FEMUR_SPEC.widthMm,
                depth: SPIDER_FEMUR_SPEC.depthMm,
                height: SPIDER_FEMUR_SPEC.heightMm,
              },
              weightG: SPIDER_FEMUR_SPEC.massG,
              colorHex: SPIDER_FEMUR_SPEC.colorHex,
            }
          : undefined,
        snap:
          femur && hip && (femur.parent_id !== hip.id || !femur.attach_site?.endsWith('_horn_mount'))
            ? {
                label: 'Snap femur_fl to hip horn_mount',
                childId: femur.id,
                parentId: hip.id,
                site: `${hip.id}_horn_mount`,
              }
            : undefined,
        inspector: femur
          ? {
              partId: femur.id,
              label: 'Position Femur along Servo Arm',
              posMm: SPIDER_FEMUR_SPEC.posMm,
              rotDeg: [0, 0, 0],
            }
          : undefined,
      };
    },
    run(actions) {
      actions.openBuild();
      ensureLegFemur(actions, FL);
      actions.setTool('select');
      actions.toast('Attached femur_fl to left_front_leg horn_mount', 'success');
    },
  },

  /* 6. Leg 1 (FL) — Foot Servo (GPIO 24, pitched 90°) */
  {
    id: 'fl_foot_servo',
    phase: 'Leg 1 (FL)',
    title: 'Mount Front-Left Foot Servo (GPIO 24)',
    featureLabel: 'Add 180° Servo + 90° X-Axis Pitch',
    instruction:
      'Add a 180° Servo named "left_front_foot" on GPIO 24 (Header #18). Snap it to the outer end of femur_fl ("right") and rotate X = 90° so the foot swings vertically.',
    whyItMatters:
      'Notice GPIO 25 is automatically locked in the Servo modal! Rotating this second servo 90° around X gives the spider leg 2 degrees of freedom: horizontal hip sweep + vertical foot lift.',
    runButtonLabel: 'Mount FL Foot Servo',
    specs: [
      { label: 'Joint / Pin', value: 'left_front_foot · GPIO 24 (Hdr #18)' },
      { label: 'Snap Parent', value: `${FL.femurId} → right` },
      { label: 'Local Pos', value: '(22, 0, −4) mm' },
      { label: 'Rotation', value: 'X = 90°, Y = 0°, Z = 0°' },
    ],
    getSubChecks: ({ assembly }) => {
      const femur = findFemurForLeg(assembly, FL);
      const foot = findServoByGpio(assembly, FL.footGpio);
      return [
        { id: 'fl-foot-add', label: '180° Servo created on GPIO 24', done: Boolean(foot) },
        {
          id: 'fl-foot-snap',
          label: 'Snapped to femur_fl outer tip',
          done: Boolean(foot && femur && foot.parent_id === femur.id),
        },
      ];
    },
    isComplete: ({ assembly }) => {
      const femur = findFemurForLeg(assembly, FL);
      const foot = findServoByGpio(assembly, FL.footGpio);
      return Boolean(foot && femur && foot.parent_id === femur.id);
    },
    getActiveTarget: ({ assembly }) => {
      const femur = findFemurForLeg(assembly, FL);
      const foot = findServoByGpio(assembly, FL.footGpio);
      if (!foot) return 'add-180-servo';
      if (!femur || foot.parent_id !== femur.id) return 'tool-snap';
      return 'inspector';
    },
    getGuidance: ({ assembly }) => {
      const femur = findFemurForLeg(assembly, FL);
      const foot = findServoByGpio(assembly, FL.footGpio);
      return {
        servo: !foot
          ? {
              model: 'mg90s_180',
              label: 'Front-Left Foot Servo',
              jointName: FL.footName,
              gpio: FL.footGpio,
              sign: 1,
            }
          : undefined,
        snap:
          foot && femur && foot.parent_id !== femur.id
            ? {
                label: 'Snap foot servo to femur_fl',
                childId: foot.id,
                parentId: femur.id,
                site: `${femur.id}_right`,
              }
            : undefined,
        inspector: foot
          ? {
              partId: foot.id,
              label: 'Rotate FL Foot Servo 90° (Pitch Axis)',
              posMm: SPIDER_FOOT_SERVO_SPEC.posMm,
              rotDeg: SPIDER_FOOT_SERVO_SPEC.rotDeg,
            }
          : undefined,
      };
    },
    run(actions) {
      actions.openBuild();
      ensureLegFootServo(actions, FL);
      actions.setTool('rotate');
      actions.toast('Mounted left_front_foot on GPIO 24 (X = 90°)', 'success');
    },
  },

  /* 7. Leg 1 (FL) — Tibia Capsule */
  {
    id: 'fl_tibia',
    phase: 'Leg 1 (FL)',
    title: 'Attach Front-Left Tibia Foot (Capsule)',
    featureLabel: 'Add Part → Capsule + horn_mount',
    instruction:
      'Click Capsule under Add Part to build "tibia_fl" (Radius 7 mm, Length 48 mm, 14 g, blue). Snap it to the foot servo’s horn_mount at (12, −28, 0) mm, X = 90°.',
    whyItMatters:
      'Capsules give smooth hemispherical contact points on the simulation floor, preventing sharp box corners from snagging during quadruped walking gaits.',
    runButtonLabel: 'Attach FL Tibia',
    specs: [
      { label: 'Part ID', value: FL.tibiaId },
      { label: 'Capsule Size', value: 'Radius 7 mm · Length 48 mm · 14 g' },
      { label: 'Snap Target', value: `${FL.footId} → horn_mount` },
      { label: 'Pose', value: '(12, −28, 0) mm · X = 90°' },
    ],
    getSubChecks: ({ assembly }) => {
      const foot = findServoByGpio(assembly, FL.footGpio);
      const tibia = findTibiaForLeg(assembly, FL);
      return [
        { id: 'fl-tibia-add', label: 'Tibia capsule created', done: Boolean(tibia) },
        {
          id: 'fl-tibia-snap',
          label: 'Snapped to foot servo horn_mount',
          done: Boolean(tibia && foot && tibia.parent_id === foot.id && tibia.attach_site?.endsWith('_horn_mount')),
        },
      ];
    },
    isComplete: ({ assembly }) => {
      const foot = findServoByGpio(assembly, FL.footGpio);
      const tibia = findTibiaForLeg(assembly, FL);
      return Boolean(tibia && foot && tibia.parent_id === foot.id && tibia.attach_site?.endsWith('_horn_mount'));
    },
    getActiveTarget: ({ assembly }) => {
      const foot = findServoByGpio(assembly, FL.footGpio);
      const tibia = findTibiaForLeg(assembly, FL);
      if (!tibia) return 'add-capsule';
      if (!foot || tibia.parent_id !== foot.id) return 'tool-snap';
      return 'inspector';
    },
    getGuidance: ({ assembly }) => {
      const foot = findServoByGpio(assembly, FL.footGpio);
      const tibia = findTibiaForLeg(assembly, FL);
      return {
        primitive: !tibia
          ? {
              kind: 'capsule',
              label: 'Front-Left Tibia Foot',
              name: FL.tibiaId,
              dims: { radius: SPIDER_TIBIA_SPEC.radiusMm, length: SPIDER_TIBIA_SPEC.lengthMm },
              weightG: SPIDER_TIBIA_SPEC.massG,
              colorHex: SPIDER_TIBIA_SPEC.colorHex,
            }
          : undefined,
        snap:
          tibia && foot && (tibia.parent_id !== foot.id || !tibia.attach_site?.endsWith('_horn_mount'))
            ? {
                label: 'Snap tibia_fl to foot horn_mount',
                childId: tibia.id,
                parentId: foot.id,
                site: `${foot.id}_horn_mount`,
              }
            : undefined,
        inspector: tibia
          ? {
              partId: tibia.id,
              label: 'Align Tibia Downward for Floor Contact',
              posMm: SPIDER_TIBIA_SPEC.posMm,
              rotDeg: SPIDER_TIBIA_SPEC.rotDeg,
            }
          : undefined,
      };
    },
    run(actions) {
      actions.openBuild();
      ensureLegTibia(actions, FL);
      actions.setTool('select');
      actions.toast('Front-Left leg complete (2 servos, 4 parts)!', 'success');
    },
  },

  /* 8. Leg 2 (RL) — GPIO 20 & 21 */
  buildFullLegStep(RL, 'rl_leg'),

  /* 9. Leg 3 (RR) — GPIO 23 & 22 */
  buildFullLegStep(RR, 'rr_leg'),

  /* 10. Leg 4 (FR) — GPIO 27 & 26 */
  buildFullLegStep(FR, 'fr_leg'),

  /* 11. Inspect Hierarchy & Edit Tools */
  {
    id: 'inspect_and_verify',
    phase: 'Verify & Compile',
    title: 'Inspect Hierarchy & Edit Gizmos',
    featureLabel: 'Parts Table + Move / Rotate / Undo',
    instruction:
      'Review all 18 parts and 8 GPIO servos (20–27) in the Parts table. Try clicking any part and switching to Move (W) or Rotate (E) in Edit Part — Undo (Ctrl+Z) always reverts edits cleanly.',
    whyItMatters:
      'Before compiling to physics, verify every leg forms an unbroken chain (chassis → hip → femur → foot → tibia) with no orphan parts and all 8 Pi0 GPIO pins uniquely assigned.',
    runButtonLabel: 'Inspect & Demo Gizmo',
    specs: [
      { label: 'Total Parts', value: '18 parts (10 primitives + 8 servos)' },
      { label: 'GPIO Coverage', value: '8 / 8 Pi0 BCM pins (20–27)' },
      { label: 'Shortcuts', value: 'Q Select · W Move · E Rotate · R Scale' },
    ],
    getSubChecks: ({ assembly, inspectedTool }) => {
      const gpios = new Set(assembly.servos.map((s) => s.gpio_pin));
      const all8 = [20, 21, 22, 23, 24, 25, 26, 27].every((pin) => gpios.has(pin));
      const attachedServos = assembly.servos.filter((s) => s.parent_id !== null).length;
      return [
        { id: 'all-8-gpio', label: 'All 8 Pi0 GPIO pins (20–27) assigned', done: all8 },
        {
          id: 'all-attached',
          label: `All servos parented into kinematic tree (${attachedServos}/8)`,
          done: attachedServos >= 8,
        },
        {
          id: 'inspected',
          label: 'Inspected a part or tested Edit gizmo',
          done: inspectedTool,
        },
      ];
    },
    isComplete: ({ assembly, inspectedTool }) => {
      const gpios = new Set(assembly.servos.map((s) => s.gpio_pin));
      const all8 = [20, 21, 22, 23, 24, 25, 26, 27].every((pin) => gpios.has(pin));
      return all8 && inspectedTool;
    },
    getActiveTarget: ({ inspectedTool }) => (inspectedTool ? 'save-compile' : 'parts-table'),
    getGuidance: () => ({}),
    run(actions) {
      actions.openBuild();
      // Ensure full assembly exists if user jumped straight here
      ensureTopShell(actions);
      for (const leg of SPIDER_LEGS) {
        ensureLegTibia(actions, leg);
      }
      actions.select(FL.hipId);
      actions.setTool('rotate');
      actions.markInspected();
      actions.toast('Selected left_front_leg with Rotate gizmo — inspect any part or continue to compile!', 'info');
    },
  },

  /* 12. Save & Compile + Live Pose Test */
  {
    id: 'compile_and_test',
    phase: 'Verify & Compile',
    title: 'Save, Compile & Test Your 8-Servo Spider',
    featureLabel: 'Save & Compile → Physical Test / Pose Sliders',
    instruction:
      'Click "Save & Compile" at the bottom of the Build panel to validate the kinematic tree and compile your custom spider into the live simulation engine, then drag the 8 servo sliders in the right panel!',
    whyItMatters:
      'Save & Compile runs backend tree validation, auto-calculates ground contact height, and publishes your custom robot as a live simulatable profile ready for keyframe movements and Pi0 export.',
    runButtonLabel: 'Save, Compile & Open Pose Test',
    specs: [
      { label: 'Validation', value: 'Tree cycles · unique GPIOs 20–27 · inertia' },
      { label: 'Next Action', value: 'Open Physical Test → Pose sliders (8 joints)' },
    ],
    getSubChecks: ({ compiledOk, rightOpen }) => [
      {
        id: 'compiled',
        label: 'Validated & compiled custom Pi0 Spider',
        done: compiledOk,
      },
      {
        id: 'sim-open',
        label: 'Opened right panel for live 8-servo Pose preview',
        done: rightOpen && compiledOk,
      },
    ],
    isComplete: ({ compiledOk }) => compiledOk,
    getActiveTarget: ({ compiledOk, rightOpen }) => {
      if (!compiledOk) return 'save-compile';
      if (!rightOpen) return 'right-tab';
      return null;
    },
    getGuidance: () => ({}),
    async run(actions) {
      actions.openBuild();
      const a = actions.getAssembly();
      if (!a.name.trim()) actions.setName(SPIDER_ROBOT_NAME);
      if (a.servos.length < 8) {
        ensureTopShell(actions);
        for (const leg of SPIDER_LEGS) {
          ensureLegTibia(actions, leg);
        }
      }
      const ok = await actions.compileAndOpenSim();
      if (ok) {
        actions.openRight();
      }
    },
  },
];

export function computeSpiderProgress(assembly: RobotAssembly): {
  servoCount: number;
  partCount: number;
  assignedGpios: Map<number, string>;
} {
  const assignedGpios = new Map<number, string>();
  for (const s of assembly.servos) {
    assignedGpios.set(s.gpio_pin, s.joint_name);
  }
  return {
    servoCount: assembly.servos.length,
    partCount: assembly.primitives.length + assembly.servos.length,
    assignedGpios,
  };
}

export function formatRgbaFromHex(hex: string): [number, number, number, number] {
  return hexToRgba(hex);
}

export function roundMm(m: number): number {
  return round(mToMm(m), 1);
}

/**
 * Deterministic 18-part, 8-servo "Pi0 Spider Custom" robot model used across
 * all three isolated tutorials (Build Demo, Movements Demo, Physical Test Demo).
 */
export function buildDemoSpiderAssembly(): RobotAssembly {
  const primitives: Primitive[] = [
    {
      id: SPIDER_CHASSIS_SPEC.id,
      kind: 'box',
      parent_id: null,
      attach_site: null,
      pos_m: [0, 0, 0],
      quat_wxyz: [1, 0, 0, 0],
      size_m: [...SPIDER_CHASSIS_SPEC.size_m] as Vec3,
      mass_kg: SPIDER_CHASSIS_SPEC.mass_kg,
      rgba: [...SPIDER_CHASSIS_SPEC.rgba] as [number, number, number, number],
      mesh_asset: null,
    },
    {
      id: SPIDER_TOP_SHELL_SPEC.id,
      kind: 'box',
      parent_id: SPIDER_CHASSIS_SPEC.id,
      attach_site: `${SPIDER_CHASSIS_SPEC.id}_top`,
      pos_m: SPIDER_TOP_SHELL_SPEC.posMm.map(mmToM) as Vec3,
      quat_wxyz: [1, 0, 0, 0],
      size_m: [...SPIDER_TOP_SHELL_SPEC.size_m] as Vec3,
      mass_kg: SPIDER_TOP_SHELL_SPEC.mass_kg,
      rgba: [...SPIDER_TOP_SHELL_SPEC.rgba] as [number, number, number, number],
      mesh_asset: null,
    },
  ];

  const servos: Servo[] = [];

  for (const leg of SPIDER_LEGS) {
    servos.push({
      id: leg.hipId,
      joint_name: leg.hipName,
      servo_model: 'mg90s_180',
      gpio_pin: leg.hipGpio,
      mounting_sign: 1,
      parent_id: SPIDER_CHASSIS_SPEC.id,
      attach_site: `${SPIDER_CHASSIS_SPEC.id}_center`,
      pos_m: leg.hipPosMm.map(mmToM) as Vec3,
      quat_wxyz: eulerDegToQuat([0, 0, leg.yawDeg]),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    });

    primitives.push({
      id: leg.femurId,
      kind: 'box',
      parent_id: leg.hipId,
      attach_site: `${leg.hipId}_horn_mount`,
      pos_m: SPIDER_FEMUR_SPEC.posMm.map(mmToM) as Vec3,
      quat_wxyz: [1, 0, 0, 0],
      size_m: [...SPIDER_FEMUR_SPEC.size_m] as Vec3,
      mass_kg: SPIDER_FEMUR_SPEC.mass_kg,
      rgba: [...SPIDER_FEMUR_SPEC.rgba] as [number, number, number, number],
      mesh_asset: null,
    });

    servos.push({
      id: leg.footId,
      joint_name: leg.footName,
      servo_model: 'mg90s_180',
      gpio_pin: leg.footGpio,
      mounting_sign: 1,
      parent_id: leg.femurId,
      attach_site: `${leg.femurId}_right`,
      pos_m: SPIDER_FOOT_SERVO_SPEC.posMm.map(mmToM) as Vec3,
      quat_wxyz: eulerDegToQuat(SPIDER_FOOT_SERVO_SPEC.rotDeg),
      cal_180: { ...DEFAULT_CAL_180 },
      cal_360: null,
    });

    primitives.push({
      id: leg.tibiaId,
      kind: 'capsule',
      parent_id: leg.footId,
      attach_site: `${leg.footId}_horn_mount`,
      pos_m: SPIDER_TIBIA_SPEC.posMm.map(mmToM) as Vec3,
      quat_wxyz: eulerDegToQuat(SPIDER_TIBIA_SPEC.rotDeg),
      size_m: [...SPIDER_TIBIA_SPEC.size_m] as Vec3,
      mass_kg: SPIDER_TIBIA_SPEC.mass_kg,
      rgba: [...SPIDER_TIBIA_SPEC.rgba] as [number, number, number, number],
      mesh_asset: null,
    });
  }

  return {
    schema_version: 'nml.assembly/1.0',
    name: SPIDER_ROBOT_NAME,
    floating_base: true,
    primitives,
    servos,
  };
}

export const DEMO_WAVE_STEPS: MovementStep[] = [
  {
    moves: { '20': 0, '21': -8, '22': -8, '23': 0, '24': 45, '25': 15, '26': -8, '27': 0 },
    speed: 'M',
    per_servo_speeds: {},
  },
  {
    moves: { '20': 0, '21': -8, '22': -8, '23': 0, '24': 45, '25': -30, '26': -8, '27': 0 },
    speed: 'F',
    per_servo_speeds: {},
  },
  {
    moves: { '20': 0, '21': -8, '22': -8, '23': 0, '24': 45, '25': 35, '26': -8, '27': 0 },
    speed: 'F',
    per_servo_speeds: {},
  },
  {
    moves: { '20': 0, '21': 0, '22': 0, '23': 0, '24': 0, '25': 0, '26': 0, '27': 0 },
    speed: 'M',
    per_servo_speeds: {},
  },
];

export function createDemoWaveMovement(): Movement {
  return {
    id: DEMO_MOVEMENT_ID,
    label: DEMO_MOVEMENT_LABEL,
    profile_id: DEMO_PROFILE_ID,
    initial_pose_deg: { '20': 0, '21': 0, '22': 0, '23': 0, '24': 0, '25': 0, '26': 0, '27': 0 },
    steps: DEMO_WAVE_STEPS.map((st) => ({
      moves: { ...st.moves },
      speed: st.speed,
      per_servo_speeds: { ...st.per_servo_speeds },
    })),
    velocity_segments: [],
  };
}

