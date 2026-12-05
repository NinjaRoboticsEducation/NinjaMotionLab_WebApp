import * as THREE from 'three';
import type { Cal180, Cal360, GpioHeader, Part, Primitive, PrimitiveKind, Quat, RobotAssembly, Servo, Vec3 } from '../api/types';
import { round } from './units';

/** NinjaRobotPi0 strict servo allowlist: BCM GPIO → physical 40-pin header (PRD §6.1C). */
export const PI0_SERVO_GPIOS: readonly GpioHeader[] = [
  { gpio: 20, header: 38 },
  { gpio: 21, header: 40 },
  { gpio: 22, header: 15 },
  { gpio: 23, header: 16 },
  { gpio: 24, header: 18 },
  { gpio: 25, header: 22 },
  { gpio: 26, header: 37 },
  { gpio: 27, header: 13 },
];

export const ALLOWED_GPIOS: ReadonlySet<number> = new Set(PI0_SERVO_GPIOS.map((g) => g.gpio));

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

/** MG90S housing 22.5 × 12.0 × 28.5 mm, 13.4 g (PRD §6.1A) — half extents in metres. */
export const SERVO_HALF_M: Vec3 = [0.01125, 0.006, 0.01425];
/** MG90S rotor shaft offset relative to stator body frame (matches mjspec_compiler.py). */
export const MG90S_SHAFT_OFFSET_M: Vec3 = [0.0055, 0, 0.0155];
export const SERVO_MASS_KG = 0.0134;

export const SERVO_SITES = ['mount_bottom', 'mount_side_L', 'mount_side_R', 'horn_mount'] as const;
export const PRIMITIVE_SITES = ['top', 'bottom', 'front', 'back', 'left', 'right', 'center'] as const;

export const isServo = (p: Part): p is Servo => 'servo_model' in p;
export const isPrimitive = (p: Part): p is Primitive => 'kind' in p;

export const allParts = (a: RobotAssembly): Part[] => [...a.primitives, ...a.servos];
export const findPart = (a: RobotAssembly, id: string | null): Part | undefined =>
  id ? allParts(a).find((p) => p.id === id) : undefined;

export function assignedGpios(a: RobotAssembly, exceptServoId?: string): Set<number> {
  return new Set(a.servos.filter((s) => s.id !== exceptServoId).map((s) => s.gpio_pin));
}

export function headerFor(gpio: number): number | undefined {
  return PI0_SERVO_GPIOS.find((g) => g.gpio === gpio)?.header;
}

/** Reasons a servo pin cannot be used, or null when it is valid. */
export function gpioError(a: RobotAssembly, gpio: number | null, exceptServoId?: string): string | null {
  if (gpio === null || Number.isNaN(gpio)) return 'Choose a GPIO pin from 20–27.';
  if (!ALLOWED_GPIOS.has(gpio)) return `GPIO ${gpio} is not a Pi0 servo pin. Use GPIO 20–27.`;
  if (assignedGpios(a, exceptServoId).has(gpio)) return `GPIO ${gpio} is already used by another servo.`;
  return null;
}

export function partLabel(p: Part): string {
  if (isServo(p)) return `${p.joint_name} (G${p.gpio_pin})`;
  return p.id;
}

/** Produces a unique id/slug that does not clash with existing part ids. */
export function uniqueId(a: RobotAssembly, base: string): string {
  const slug =
    base
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'part';
  const ids = new Set(allParts(a).map((p) => p.id));
  if (!ids.has(slug)) return slug;
  let i = 2;
  while (ids.has(`${slug}_${i}`)) i += 1;
  return `${slug}_${i}`;
}

export function uniqueJointName(a: RobotAssembly, base: string): string {
  const names = new Set(a.servos.map((s) => s.joint_name));
  const slug = base.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'joint';
  if (!names.has(slug)) return slug;
  let i = 2;
  while (names.has(`${slug}_${i}`)) i += 1;
  return `${slug}_${i}`;
}

/** Half-extents (m) of a part's bounding box in its local frame. */
export function halfExtents(p: Part): Vec3 {
  if (isServo(p)) return SERVO_HALF_M;
  const [a, b, c] = p.size_m;
  switch (p.kind) {
    case 'sphere':
      return [a, a, a];
    case 'capsule':
      return [a, a, b + a];
    case 'cylinder':
      return [a, a, b];
    case 'box':
      return [a, b, c];
  }
}

export function siteNames(p: Part): string[] {
  return (isServo(p) ? SERVO_SITES : PRIMITIVE_SITES).map((s) => `${p.id}_${s}`);
}

/** Site offset (m) in the parent's local frame. MuJoCo Z-up: top = +Z, front = +X, left = +Y. */
export function siteOffset(p: Part, site: string): Vec3 {
  const suffix = site.startsWith(`${p.id}_`) ? site.slice(p.id.length + 1) : site;
  const [hx, hy, hz] = halfExtents(p);
  switch (suffix) {
    case 'top':
      return [0, 0, hz];
    case 'bottom':
    case 'mount_bottom':
      return [0, 0, -hz];
    case 'front':
      return [hx, 0, 0];
    case 'back':
      return [-hx, 0, 0];
    case 'left':
    case 'mount_side_L':
      return [0, hy, 0];
    case 'right':
    case 'mount_side_R':
      return [0, -hy, 0];
    case 'horn_mount':
      return [0, 0, hz + 0.004];
    default:
      return [0, 0, 0];
  }
}

/** Returns ids of `id` and every descendant. */
export function subtreeIds(a: RobotAssembly, id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  const parts = allParts(a);
  while (grew) {
    grew = false;
    for (const p of parts) {
      if (p.parent_id && out.has(p.parent_id) && !out.has(p.id)) {
        out.add(p.id);
        grew = true;
      }
    }
  }
  return out;
}

/**
 * Composes full world-space position and quaternion for `id` along its ancestor chain,
 * accounting for rotated parents and MG90S servo `horn_mount` rotor offset.
 */
export function computeWorldTransform(a: RobotAssembly, id: string): { pos_m: Vec3; quat_wxyz: Quat } {
  const chain: Part[] = [];
  const visited = new Set<string>();
  let cur = findPart(a, id);
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    chain.unshift(cur);
    cur = findPart(a, cur.parent_id);
  }

  const worldM = new THREE.Matrix4();
  const unitScale = new THREE.Vector3(1, 1, 1);

  for (const node of chain) {
    if (node.parent_id) {
      const parent = findPart(a, node.parent_id);
      if (
        parent &&
        isServo(parent) &&
        node.attach_site &&
        (node.attach_site === 'horn_mount' || node.attach_site.endsWith('_horn_mount'))
      ) {
        const shaftM = new THREE.Matrix4().makeTranslation(
          MG90S_SHAFT_OFFSET_M[0],
          MG90S_SHAFT_OFFSET_M[1],
          MG90S_SHAFT_OFFSET_M[2],
        );
        worldM.multiply(shaftM);
      }
    }
    const localP = new THREE.Vector3(node.pos_m[0], node.pos_m[1], node.pos_m[2]);
    const localQ = new THREE.Quaternion(
      node.quat_wxyz[1],
      node.quat_wxyz[2],
      node.quat_wxyz[3],
      node.quat_wxyz[0],
    ).normalize();
    const localM = new THREE.Matrix4().compose(localP, localQ, unitScale);
    worldM.multiply(localM);
  }

  const outPos = new THREE.Vector3();
  const outQuat = new THREE.Quaternion();
  const outScale = new THREE.Vector3();
  worldM.decompose(outPos, outQuat, outScale);
  outQuat.normalize();

  return {
    pos_m: [round(outPos.x, 6), round(outPos.y, 6), round(outPos.z, 6)],
    quat_wxyz: [round(outQuat.w, 6), round(outQuat.x, 6), round(outQuat.y, 6), round(outQuat.z, 6)],
  };
}

export const DEFAULT_SIZES_MM: Record<PrimitiveKind, Record<string, number>> = {
  sphere: { radius: 15 },
  capsule: { radius: 8, length: 40 },
  box: { width: 40, depth: 40, height: 40 },
  cylinder: { radius: 10, length: 30 },
};
