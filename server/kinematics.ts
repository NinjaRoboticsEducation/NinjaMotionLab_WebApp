import { compilePi0Schedule, evalPi0Easing } from './presets.ts';
import {
  MG90S_HOUSING_HALF_M,
  MG90S_SHAFT_OFFSET_M,
  type BodyPose,
  type CompiledSegment,
  type MovementDocument,
  type Primitive,
  type Quat,
  type RobotAssembly,
  type Servo,
  type SimJoint,
  type Vec3,
} from './types.ts';

function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (n < 1e-12) return [1, 0, 0, 0];
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

function quatMul(a: Quat, b: Quat): Quat {
  const [aw, ax, ay, az] = a;
  const [bw, bx, by, bz] = b;
  return quatNormalize([
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ]);
}

function quatRotateVec(q: Quat, v: Vec3): Vec3 {
  const [w, x, y, z] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx),
  ];
}

function quatFromAxisAngleZ(angleRad: number): Quat {
  const half = angleRad * 0.5;
  return [Math.cos(half), 0, 0, Math.sin(half)];
}

function quatFromEulerSmall(rx: number, ry: number): Quat {
  const cx = Math.cos(rx * 0.5);
  const sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5);
  const sy = Math.sin(ry * 0.5);
  return quatNormalize([cx * cy, sx * cy, cx * sy, -sx * sy]);
}

function addVec(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function roundVec(v: Vec3, d = 5): Vec3 {
  const f = 10 ** d;
  return [Math.round(v[0] * f) / f, Math.round(v[1] * f) / f, Math.round(v[2] * f) / f];
}

function roundQuat(q: Quat, d = 5): Quat {
  const f = 10 ** d;
  return [
    Math.round(q[0] * f) / f,
    Math.round(q[1] * f) / f,
    Math.round(q[2] * f) / f,
    Math.round(q[3] * f) / f,
  ];
}

type TaggedNode = { kind: 'primitive'; node: Primitive } | { kind: 'servo'; node: Servo };

function topologicalOrder(assembly: RobotAssembly): TaggedNode[] {
  const map = new Map<string, TaggedNode>();
  for (const p of assembly.primitives) map.set(p.id, { kind: 'primitive', node: p });
  for (const s of assembly.servos) map.set(s.id, { kind: 'servo', node: s });

  const ordered: TaggedNode[] = [];
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const entry = map.get(id);
    if (!entry) return;
    const pid = entry.node.parent_id;
    if (pid && map.has(pid)) visit(pid);
    ordered.push(entry);
  };
  for (const id of map.keys()) visit(id);
  return ordered;
}

function partLowestLocalZ(entry: TaggedNode, worldQuat: Quat): number {
  const localAxisZ = quatRotateVec(worldQuat, [0, 0, 1]);
  const localAxisX = quatRotateVec(worldQuat, [1, 0, 0]);
  const localAxisY = quatRotateVec(worldQuat, [0, 1, 0]);
  if (entry.kind === 'servo') {
    const [hx, hy, hz] = MG90S_HOUSING_HALF_M;
    return (
      Math.abs(localAxisX[2]) * hx + Math.abs(localAxisY[2]) * hy + Math.abs(localAxisZ[2]) * hz
    );
  }
  const p = entry.node;
  const [a, b, c] = p.size_m;
  switch (p.kind) {
    case 'box':
      return Math.abs(localAxisX[2]) * a + Math.abs(localAxisY[2]) * b + Math.abs(localAxisZ[2]) * c;
    case 'sphere':
      return a;
    case 'capsule':
      return Math.abs(localAxisZ[2]) * b + a;
    case 'cylinder': {
      const zz = localAxisZ[2];
      return Math.abs(zz) * b + Math.sqrt(Math.max(0, 1 - zz * zz)) * a;
    }
  }
}

export function computeForwardKinematics(
  assembly: RobotAssembly,
  jointAnglesRad: Map<number, number>,
  rootPos: Vec3,
  rootQuat: Quat,
): { bodies: Record<string, BodyPose>; minZ: number } {
  const ordered = topologicalOrder(assembly);
  const attachFrame = new Map<string, BodyPose>();
  const bodies: Record<string, BodyPose> = {
    robot_root: { pos: roundVec(rootPos), quat: roundQuat(rootQuat) },
  };
  attachFrame.set('__root__', { pos: rootPos, quat: rootQuat });

  let minZ = Infinity;

  for (const entry of ordered) {
    const node = entry.node;
    const parentFrame = attachFrame.get(node.parent_id ?? '__root__') ?? {
      pos: rootPos,
      quat: rootQuat,
    };

    const worldPos = addVec(parentFrame.pos, quatRotateVec(parentFrame.quat, node.pos_m));
    const worldQuat = quatMul(parentFrame.quat, quatNormalize(node.quat_wxyz));
    bodies[node.id] = { pos: roundVec(worldPos), quat: roundQuat(worldQuat) };

    const halfZ = partLowestLocalZ(entry, worldQuat);
    if (worldPos[2] - halfZ < minZ) {
      minZ = worldPos[2] - halfZ;
    }

    if (entry.kind === 'primitive') {
      attachFrame.set(node.id, { pos: worldPos, quat: worldQuat });
    } else {
      const angle = jointAnglesRad.get(node.gpio_pin) ?? 0;
      const rotorPos = addVec(worldPos, quatRotateVec(worldQuat, MG90S_SHAFT_OFFSET_M));
      const hingeQuat = quatFromAxisAngleZ(angle * node.mounting_sign);
      const rotorQuat = quatMul(worldQuat, hingeQuat);
      bodies[`${node.id}_rotor`] = { pos: roundVec(rotorPos), quat: roundQuat(rotorQuat) };
      attachFrame.set(node.id, { pos: rotorPos, quat: rotorQuat });
    }
  }

  return { bodies, minZ: Number.isFinite(minZ) ? minZ : 0 };
}

export function computeAutoRootZ(assembly: RobotAssembly): number {
  const zeroAngles = new Map<number, number>();
  const { minZ } = computeForwardKinematics(assembly, zeroAngles, [0, 0, 0], [1, 0, 0, 0]);
  return minZ < 0 ? Math.round((-minZ + 0.002) * 10000) / 10000 : 0.002;
}

export class TrajectoryScheduler {
  readonly movement: MovementDocument;
  readonly segments: CompiledSegment[] = [];
  readonly durationS: number;
  private readonly servoMode = new Map<number, 'mg90s_180' | 'mg90s_360'>();
  private readonly maxRadS = new Map<number, number>();
  private readonly spinPolarity = new Map<number, 1 | -1>();
  private readonly initialPoseDeg = new Map<number, number>();

  constructor(movement: MovementDocument, assembly: RobotAssembly) {
    this.movement = movement;
    const speedLimits: Record<number, number> = {};
    for (const s of assembly.servos) {
      this.servoMode.set(s.gpio_pin, s.servo_model);
      this.maxRadS.set(s.gpio_pin, s.cal_360?.max_rad_s ?? 10.5);
      this.spinPolarity.set(s.gpio_pin, s.cal_360?.spin_polarity ?? 1);
      speedLimits[s.gpio_pin] = s.cal_180?.speed_percent ?? 80;
      this.initialPoseDeg.set(s.gpio_pin, Number(movement.initial_pose_deg[String(s.gpio_pin)] ?? 0));
    }
    for (const [k, v] of Object.entries(movement.initial_pose_deg ?? {})) {
      this.initialPoseDeg.set(Number(k), Number(v));
    }

    if (movement.steps.length > 0) {
      this.segments = compilePi0Schedule(
        movement.steps,
        movement.initial_pose_deg,
        speedLimits,
      );
    }

    const posDurationS = this.segments.length
      ? this.segments[this.segments.length - 1].end_ms / 1000
      : 0;
    const velDurationS =
      movement.velocity_segments.reduce((acc, v) => acc + v.duration_ms, 0) / 1000;
    this.durationS = Math.max(posDurationS, velDurationS, 0.05);
  }

  initialTargetsRad(): Map<number, number> {
    const out = new Map<number, number>();
    for (const [pin, mode] of this.servoMode.entries()) {
      if (mode === 'mg90s_180') {
        out.set(pin, ((this.initialPoseDeg.get(pin) ?? 0) * Math.PI) / 180);
      } else {
        out.set(pin, 0);
      }
    }
    return out;
  }

  sampleCtrl(simTimeS: number): Map<number, number> {
    const targets = this.initialTargetsRad();
    const tS = Math.max(0, simTimeS);

    if (this.segments.length > 0) {
      const tMs = tS * 1000;
      let activeSeg: CompiledSegment | null = null;
      for (const seg of this.segments) {
        if (tMs <= seg.end_ms) {
          activeSeg = seg;
          break;
        }
        for (const [pinStr, deg] of Object.entries(seg.moves)) {
          const pin = Number(pinStr);
          if (this.servoMode.get(pin) === 'mg90s_180') {
            targets.set(pin, (deg * Math.PI) / 180);
          }
        }
      }
      if (activeSeg) {
        const segElapsedS = Math.max(0, tS - activeSeg.start_ms / 1000);
        for (const [pinStr, targetDeg] of Object.entries(activeSeg.moves)) {
          const pin = Number(pinStr);
          if (this.servoMode.get(pin) !== 'mg90s_180') continue;
          const startDeg = activeSeg.start_angles_deg[pin] ?? this.initialPoseDeg.get(pin) ?? 0;
          const pinDurS = activeSeg.per_pin_duration_s[pin] ?? 0;
          let degNow = targetDeg;
          if (pinDurS > 1e-9) {
            const progress = Math.min(1, segElapsedS / pinDurS);
            const eased = evalPi0Easing(activeSeg.easing, progress);
            degNow = startDeg + (targetDeg - startDeg) * eased;
          }
          targets.set(pin, (degNow * Math.PI) / 180);
        }
      }
    }

    if (this.movement.velocity_segments.length > 0) {
      let cursorS = 0;
      for (const vseg of this.movement.velocity_segments) {
        const segDurS = vseg.duration_ms / 1000;
        if (tS >= cursorS && tS < cursorS + segDurS) {
          for (const [pinStr, normSpeed] of Object.entries(vseg.pin_speeds_norm)) {
            const pin = Number(pinStr);
            if (this.servoMode.get(pin) === 'mg90s_360') {
              const maxV = this.maxRadS.get(pin) ?? 10.5;
              const pol = this.spinPolarity.get(pin) ?? 1;
              targets.set(pin, normSpeed * maxV * pol);
            }
          }
          break;
        }
        cursorS += segDurS;
      }
    }

    return targets;
  }
}

export interface PoseFrame {
  sim_time_s: number;
  base_pos_m: Vec3;
  base_quat_wxyz: Quat;
  tilt_rad: number;
  fell_over: boolean;
  rmse_rad: number;
  vel_rmse_rad_s: number;
  max_error_rad: number;
  saturated_actuators: string[];
  joints: SimJoint[];
  bodies: Record<string, BodyPose>;
}

export function evaluateSimulationPass(opts: {
  complete: boolean;
  fellOver: boolean;
  maxTiltRad: number;
  fallTiltThresholdRad: number;
  rmseRad: number;
  velRmseRadS: number;
  maxErrorRad: number;
}): { passed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!opts.complete) reasons.push('Simulation did not run to completion.');
  if (opts.fellOver || opts.maxTiltRad > opts.fallTiltThresholdRad) {
    reasons.push(`Robot exceeded stability tilt threshold (${opts.maxTiltRad.toFixed(2)} rad).`);
  }
  if (opts.rmseRad > 0.35) {
    reasons.push(`High joint tracking RMSE (${opts.rmseRad.toFixed(3)} rad).`);
  }
  if (opts.velRmseRadS > 3.5) {
    reasons.push(`High velocity tracking RMSE (${opts.velRmseRadS.toFixed(2)} rad/s).`);
  }
  return { passed: reasons.length === 0, reasons };
}

export class SimulationRunner {
  readonly assembly: RobotAssembly;
  readonly rootZ: number;
  simTimeS = 0;

  private readonly observedRad = new Map<number, number>();
  private readonly observedVel = new Map<number, number>();
  private readonly targetRad = new Map<number, number>();
  private readonly targetVel = new Map<number, number>();
  private readonly saturated = new Set<string>();
  private basePos: Vec3;
  private baseQuat: Quat = [1, 0, 0, 0];
  private tiltRad = 0;
  private fellOver = false;
  private sumSqPosErr = 0;
  private posSamples = 0;
  private sumSqVelErr = 0;
  private velSamples = 0;
  private maxErrorRad = 0;

  constructor(assembly: RobotAssembly, rootZ: number | null) {
    this.assembly = assembly;
    this.rootZ = rootZ !== null ? rootZ : computeAutoRootZ(assembly);
    this.basePos = [0, 0, this.rootZ];
    this.reset();
  }

  reset(): void {
    this.simTimeS = 0;
    this.basePos = [0, 0, this.rootZ];
    this.baseQuat = [1, 0, 0, 0];
    this.tiltRad = 0;
    this.fellOver = false;
    this.sumSqPosErr = 0;
    this.posSamples = 0;
    this.sumSqVelErr = 0;
    this.velSamples = 0;
    this.maxErrorRad = 0;
    this.saturated.clear();
    for (const s of this.assembly.servos) {
      this.observedRad.set(s.gpio_pin, 0);
      this.observedVel.set(s.gpio_pin, 0);
      this.targetRad.set(s.gpio_pin, 0);
      this.targetVel.set(s.gpio_pin, 0);
    }
  }

  previewPose(targets: Map<number, number>): PoseFrame {
    this.saturated.clear();
    for (const s of this.assembly.servos) {
      const val = targets.get(s.gpio_pin) ?? this.observedRad.get(s.gpio_pin) ?? 0;
      if (s.servo_model === 'mg90s_180') {
        const lo = ((s.cal_180?.angle_min_deg ?? -90) * Math.PI) / 180;
        const hi = ((s.cal_180?.angle_max_deg ?? 90) * Math.PI) / 180;
        const clamped = Math.max(lo, Math.min(hi, val));
        this.targetRad.set(s.gpio_pin, clamped);
        this.observedRad.set(s.gpio_pin, clamped);
        this.targetVel.set(s.gpio_pin, 0);
        this.observedVel.set(s.gpio_pin, 0);
      } else {
        this.targetVel.set(s.gpio_pin, val);
        this.observedVel.set(s.gpio_pin, val);
      }
    }
    this.basePos = [0, 0, this.rootZ];
    this.baseQuat = [1, 0, 0, 0];
    this.tiltRad = 0;
    this.fellOver = false;
    return this.snapshotFrame();
  }

  stepPhysics(ctrl: Map<number, number>, dtS = 0.01): PoseFrame {
    const substeps = 5;
    const h = dtS / substeps;
    const maxPosSpeedRadS = (600 * Math.PI) / 180; // MG90S ~600 deg/s unloaded

    for (let step = 0; step < substeps; step++) {
      this.simTimeS += h;
      this.saturated.clear();

      let swayX = 0;
      let swayY = 0;
      for (const s of this.assembly.servos) {
        const pin = s.gpio_pin;
        const actName = `act_gpio${pin}_${s.joint_name}`;
        if (s.servo_model === 'mg90s_180') {
          const lo = ((s.cal_180?.angle_min_deg ?? -90) * Math.PI) / 180;
          const hi = ((s.cal_180?.angle_max_deg ?? 90) * Math.PI) / 180;
          const target = Math.max(lo, Math.min(hi, ctrl.get(pin) ?? 0));
          const cur = this.observedRad.get(pin) ?? 0;
          const vel = this.observedVel.get(pin) ?? 0;

          // Second-order critically damped servo tracking (MG90S KP=3.5, dampratio=0.6)
          const err = target - cur;
          const wn = 28.0;
          const zeta = 0.72;
          let acc = wn * wn * err - 2 * zeta * wn * vel;
          const maxAcc = 180.0;
          if (Math.abs(acc) > maxAcc) {
            acc = Math.sign(acc) * maxAcc;
            this.saturated.add(actName);
          }
          const nextVel = Math.max(-maxPosSpeedRadS, Math.min(maxPosSpeedRadS, vel + acc * h));
          const nextPos = Math.max(lo, Math.min(hi, cur + nextVel * h));

          this.targetRad.set(pin, target);
          this.observedRad.set(pin, nextPos);
          this.observedVel.set(pin, nextVel);
          this.targetVel.set(pin, 0);

          swayX += Math.sin(nextPos) * 0.008;
          swayY += Math.cos(nextPos) * 0.004;
        } else {
          const maxV = s.cal_360?.max_rad_s ?? 10.5;
          const targetV = Math.max(-maxV, Math.min(maxV, ctrl.get(pin) ?? 0));
          const curV = this.observedVel.get(pin) ?? 0;
          const curP = this.observedRad.get(pin) ?? 0;
          const nextV = curV + (targetV - curV) * Math.min(1, h * 20);
          this.targetVel.set(pin, targetV);
          this.observedVel.set(pin, nextV);
          this.observedRad.set(pin, curP + nextV * h);
          this.targetRad.set(pin, curP + targetV * h);
        }
      }

      // Ground-contact floor clamping & subtle dynamic body balance response
      if (this.assembly.floating_base) {
        const roll = Math.max(-0.22, Math.min(0.22, swayX));
        const pitch = Math.max(-0.22, Math.min(0.22, (swayY - 0.03) * 0.5));
        this.baseQuat = quatFromEulerSmall(roll, pitch);
        this.tiltRad = Math.hypot(roll, pitch);
        const fkProbe = computeForwardKinematics(
          this.assembly,
          this.observedRad,
          [0, 0, this.rootZ],
          this.baseQuat,
        );
        const floorLift = fkProbe.minZ < 0 ? -fkProbe.minZ : 0;
        const settledZ = Math.max(this.rootZ * 0.85, this.rootZ + floorLift);
        this.basePos = [0, 0, settledZ];
        this.fellOver = this.tiltRad > 1.05 || settledZ < 0.015;
      }
    }

    for (const s of this.assembly.servos) {
      const pin = s.gpio_pin;
      if (s.servo_model === 'mg90s_180') {
        const err = Math.abs((this.targetRad.get(pin) ?? 0) - (this.observedRad.get(pin) ?? 0));
        this.sumSqPosErr += err * err;
        this.posSamples += 1;
        if (err > this.maxErrorRad) this.maxErrorRad = err;
      } else {
        const err = Math.abs((this.targetVel.get(pin) ?? 0) - (this.observedVel.get(pin) ?? 0));
        this.sumSqVelErr += err * err;
        this.velSamples += 1;
      }
    }

    return this.snapshotFrame();
  }

  snapshotFrame(): PoseFrame {
    const { bodies } = computeForwardKinematics(
      this.assembly,
      this.observedRad,
      this.basePos,
      this.baseQuat,
    );

    const joints: SimJoint[] = this.assembly.servos.map((s) => {
      const pin = s.gpio_pin;
      const actName = `act_gpio${pin}_${s.joint_name}`;
      return {
        name: `${s.joint_name}_hinge`,
        label: s.joint_name.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
        gpio: pin,
        control_mode: s.servo_model === 'mg90s_180' ? 'position' : 'velocity',
        target_rad: Math.round((this.targetRad.get(pin) ?? 0) * 1e5) / 1e5,
        observed_rad: Math.round((this.observedRad.get(pin) ?? 0) * 1e5) / 1e5,
        target_vel_rad_s: Math.round((this.targetVel.get(pin) ?? 0) * 1e5) / 1e5,
        observed_vel_rad_s: Math.round((this.observedVel.get(pin) ?? 0) * 1e5) / 1e5,
        saturated: this.saturated.has(actName),
      };
    });

    const rmseRad = this.posSamples > 0 ? Math.sqrt(this.sumSqPosErr / this.posSamples) : 0;
    const velRmseRadS = this.velSamples > 0 ? Math.sqrt(this.sumSqVelErr / this.velSamples) : 0;

    return {
      sim_time_s: this.simTimeS,
      base_pos_m: roundVec(this.basePos),
      base_quat_wxyz: roundQuat(this.baseQuat),
      tilt_rad: this.tiltRad,
      fell_over: this.fellOver,
      rmse_rad: rmseRad,
      vel_rmse_rad_s: velRmseRadS,
      max_error_rad: this.maxErrorRad,
      saturated_actuators: [...this.saturated],
      joints,
      bodies,
    };
  }
}

export function generateMjcfXml(assembly: RobotAssembly, rootZ: number): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines: string[] = [
    `<mujoco model="${esc(assembly.name)}">`,
    `  <compiler angle="radian" inertiafromgeom="auto"/>`,
    `  <option timestep="0.002" integrator="implicitfast"/>`,
    `  <worldbody>`,
    `    <geom name="floor" type="plane" size="0 0 0.05" rgba="0.85 0.87 0.90 1"/>`,
    `    <body name="robot_root" pos="0 0 ${rootZ.toFixed(4)}">`,
  ];
  if (assembly.floating_base) {
    lines.push(`      <freejoint name="root_freejoint"/>`);
  }
  for (const p of assembly.primitives) {
    lines.push(
      `      <body name="${esc(p.id)}" pos="${p.pos_m.join(' ')}" quat="${p.quat_wxyz.join(' ')}">`,
    );
    lines.push(
      `        <geom name="${esc(p.id)}_geom" type="${p.kind}" size="${p.size_m.join(' ')}" mass="${p.mass_kg}" rgba="${p.rgba.join(' ')}"/>`,
    );
    lines.push(`      </body>`);
  }
  for (const s of assembly.servos) {
    lines.push(
      `      <body name="${esc(s.joint_name)}_stator" pos="${s.pos_m.join(' ')}" quat="${s.quat_wxyz.join(' ')}">`,
    );
    lines.push(
      `        <body name="${esc(s.joint_name)}_rotor" pos="${MG90S_SHAFT_OFFSET_M.join(' ')}">`,
    );
    lines.push(
      `          <joint name="${esc(s.joint_name)}_hinge" type="hinge" axis="0 0 ${s.mounting_sign}" armature="5e-5" damping="0.001"/>`,
    );
    lines.push(`        </body>`);
    lines.push(`      </body>`);
  }
  lines.push(`    </body>`);
  lines.push(`  </worldbody>`);
  lines.push(`  <actuator>`);
  for (const s of assembly.servos) {
    const tag = s.servo_model === 'mg90s_180' ? 'position' : 'velocity';
    const gain = s.servo_model === 'mg90s_180' ? 'kp="3.5" dampratio="0.6"' : 'kv="0.05"';
    lines.push(
      `    <${tag} name="act_gpio${s.gpio_pin}_${esc(s.joint_name)}" joint="${esc(s.joint_name)}_hinge" ${gain}/>`,
    );
  }
  lines.push(`  </actuator>`);
  lines.push(`</mujoco>`);
  return lines.join('\n');
}
