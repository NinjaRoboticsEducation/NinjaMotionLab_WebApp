import type { PrimitiveKind, Vec3 } from '../api/types';

export const mmToM = (mm: number) => mm / 1000;
export const mToMm = (m: number) => m * 1000;
export const gToKg = (g: number) => g / 1000;
export const kgToG = (kg: number) => kg * 1000;
export const degToRad = (d: number) => (d * Math.PI) / 180;
export const radToDeg = (r: number) => (r * 180) / Math.PI;

/** Round to n decimals without float noise (e.g. 0.1 + 0.2). */
export const round = (v: number, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

/** Signed fixed formatting used by diagnostics: `+0.000`. */
export const signed = (v: number, digits = 3) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;

/** Modal dimension fields (mm) → MuJoCo `size_m` convention. */
export function sizeFromMm(kind: PrimitiveKind, d: Record<string, number>): Vec3 {
  switch (kind) {
    case 'sphere':
      return [mmToM(d.radius), 0, 0];
    case 'capsule':
    case 'cylinder':
      return [mmToM(d.radius), mmToM(d.length) / 2, 0];
    case 'box':
      return [mmToM(d.width) / 2, mmToM(d.depth) / 2, mmToM(d.height) / 2];
  }
}

/** MuJoCo `size_m` → modal dimension fields (mm). */
export function sizeToMm(kind: PrimitiveKind, s: Vec3): Record<string, number> {
  switch (kind) {
    case 'sphere':
      return { radius: round(mToMm(s[0]), 2) };
    case 'capsule':
    case 'cylinder':
      return { radius: round(mToMm(s[0]), 2), length: round(mToMm(s[1]) * 2, 2) };
    case 'box':
      return { width: round(mToMm(s[0]) * 2, 2), depth: round(mToMm(s[1]) * 2, 2), height: round(mToMm(s[2]) * 2, 2) };
  }
}

export function hexToRgba(hex: string): [number, number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [0.55, 0.58, 0.62, 1];
  const n = parseInt(m[1], 16);
  return [round(((n >> 16) & 255) / 255), round(((n >> 8) & 255) / 255), round((n & 255) / 255), 1];
}

export function rgbaToHex([r, g, b]: readonly number[]): string {
  const c = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Euler XYZ (deg) ↔ quaternion WXYZ, used by the numeric inspector. */
export function eulerDegToQuat([x, y, z]: Vec3): [number, number, number, number] {
  const [cx, sx] = [Math.cos(degToRad(x) / 2), Math.sin(degToRad(x) / 2)];
  const [cy, sy] = [Math.cos(degToRad(y) / 2), Math.sin(degToRad(y) / 2)];
  const [cz, sz] = [Math.cos(degToRad(z) / 2), Math.sin(degToRad(z) / 2)];
  // intrinsic XYZ (matches THREE.Euler 'XYZ')
  return [
    round(cx * cy * cz - sx * sy * sz, 6),
    round(sx * cy * cz + cx * sy * sz, 6),
    round(cx * sy * cz - sx * cy * sz, 6),
    round(cx * cy * sz + sx * sy * cz, 6),
  ];
}

export function quatToEulerDeg([w, x, y, z]: readonly number[]): Vec3 {
  // THREE.Euler.setFromRotationMatrix, order XYZ
  const m11 = 1 - 2 * (y * y + z * z);
  const m12 = 2 * (x * y - z * w);
  const m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z);
  const m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w);
  const m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  let ex: number;
  let ez: number;
  if (Math.abs(m13) < 0.9999999) {
    ex = Math.atan2(-m23, m33);
    ez = Math.atan2(-m12, m11);
  } else {
    ex = Math.atan2(m32, m22);
    ez = 0;
  }
  return [round(radToDeg(ex), 2), round(radToDeg(ey), 2), round(radToDeg(ez), 2)];
}

/** pi0servo timing (PRD §6.2C): velocity = 600 × speed% × mode factor (deg/s). */
export const SPEED_FACTOR = { F: 1, M: 0.75, S: 0.5 } as const;
export function stepDurationMs(
  from: Record<string, number>,
  to: Record<string, number>,
  speed: keyof typeof SPEED_FACTOR,
  speedPercent = 80,
): number {
  const v = 600 * (speedPercent / 100) * SPEED_FACTOR[speed];
  let t = 0;
  for (const [pin, target] of Object.entries(to)) {
    t = Math.max(t, Math.abs(target - (from[pin] ?? 0)) / v);
  }
  return Math.floor(t * 1000 + 0.5);
}
