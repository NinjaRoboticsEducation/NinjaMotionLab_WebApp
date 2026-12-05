import { create } from 'zustand';
import type { Cal180, Cal360, Part, PrimitiveKind, Quat, Rgba, RobotAssembly, ServoModel, Vec3 } from '../api/types';
import {
  DEFAULT_CAL_180,
  DEFAULT_CAL_360,
  computeWorldTransform,
  findPart,
  gpioError,
  isServo,
  siteOffset,
  subtreeIds,
  uniqueId,
  uniqueJointName,
} from '../lib/assembly';

export const HISTORY_LIMIT = 100;

export const emptyAssembly = (name = ''): RobotAssembly => ({
  schema_version: 'nml.assembly/1.0',
  name,
  floating_base: true,
  primitives: [],
  servos: [],
});

export interface NewPrimitive {
  name: string;
  kind: PrimitiveKind;
  size_m: Vec3;
  mass_kg: number;
  rgba: Rgba;
}

export interface NewServo {
  servo_model: ServoModel;
  gpio_pin: number;
  joint_name: string;
  mounting_sign: 1 | -1;
  cal_180?: Cal180;
  cal_360?: Cal360;
}

export type PartPatch = Partial<{
  pos_m: Vec3;
  quat_wxyz: Quat;
  size_m: Vec3;
  mass_kg: number;
  rgba: Rgba;
  joint_name: string;
  gpio_pin: number;
  mounting_sign: 1 | -1;
  cal_180: Cal180 | null;
  cal_360: Cal360 | null;
}>;

interface AssemblyState {
  assembly: RobotAssembly;
  past: RobotAssembly[];
  future: RobotAssembly[];
  selectedId: string | null;
  /** True once edited since last successful compile. */
  dirty: boolean;

  select: (id: string | null) => void;
  /** Pushes `next` as a new undoable state. */
  commit: (next: RobotAssembly) => void;
  undo: () => void;
  redo: () => void;
  /** Replaces the assembly and clears history (New / initial load). */
  reset: (a?: RobotAssembly) => void;
  markCompiled: () => void;

  setName: (name: string) => void;
  addPrimitive: (p: NewPrimitive) => string;
  /** Throws if the GPIO pin is invalid or already assigned. */
  addServo: (s: NewServo) => string;
  updatePart: (id: string, patch: PartPatch) => void;
  deletePart: (id: string) => void;
  snapTo: (childId: string, parentId: string, site: string) => void;
  detach: (id: string) => void;
}

const clone = <T>(v: T): T => structuredClone(v);

/** Places a new part on top of the selected part (or at the origin, resting on the grid). */
function spawnPos(a: RobotAssembly, halfZ: number): Vec3 {
  const top = a.primitives.reduce((z, p) => Math.max(z, p.pos_m[2] + (p.kind === 'box' ? p.size_m[2] : p.size_m[0])), 0);
  return [0, 0, a.primitives.length ? top + halfZ + 0.005 : halfZ];
}

function mapPart(a: RobotAssembly, id: string, fn: (p: Part) => Part): RobotAssembly {
  return {
    ...a,
    primitives: a.primitives.map((p) => (p.id === id ? (fn(p) as typeof p) : p)),
    servos: a.servos.map((s) => (s.id === id ? (fn(s) as typeof s) : s)),
  };
}

export const useAssemblyStore = create<AssemblyState>((set, get) => ({
  assembly: emptyAssembly(),
  past: [],
  future: [],
  selectedId: null,
  dirty: false,

  select: (id) => set({ selectedId: id }),

  commit: (next) =>
    set((s) => ({
      past: [...s.past, s.assembly].slice(-HISTORY_LIMIT),
      future: [],
      assembly: next,
      dirty: true,
      selectedId: s.selectedId && findPart(next, s.selectedId) ? s.selectedId : null,
    })),

  undo: () =>
    set((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return {
        past: s.past.slice(0, -1),
        future: [s.assembly, ...s.future],
        assembly: prev,
        dirty: true,
        selectedId: s.selectedId && findPart(prev, s.selectedId) ? s.selectedId : null,
      };
    }),

  redo: () =>
    set((s) => {
      if (!s.future.length) return s;
      const [next, ...rest] = s.future;
      return {
        past: [...s.past, s.assembly],
        future: rest,
        assembly: next,
        dirty: true,
        selectedId: s.selectedId && findPart(next, s.selectedId) ? s.selectedId : null,
      };
    }),

  reset: (a) => set({ assembly: a ? clone(a) : emptyAssembly(), past: [], future: [], selectedId: null, dirty: false }),
  markCompiled: () => set({ dirty: false }),

  setName: (name) => {
    const a = get().assembly;
    if (a.name === name) return;
    get().commit({ ...a, name });
  },

  addPrimitive: (p) => {
    const a = get().assembly;
    const id = uniqueId(a, p.name || p.kind);
    const halfZ = p.kind === 'box' ? p.size_m[2] : p.kind === 'sphere' ? p.size_m[0] : p.size_m[1] + (p.kind === 'capsule' ? p.size_m[0] : 0);
    get().commit({
      ...a,
      primitives: [
        ...a.primitives,
        {
          id,
          kind: p.kind,
          parent_id: null,
          attach_site: null,
          pos_m: spawnPos(a, halfZ),
          quat_wxyz: [1, 0, 0, 0],
          size_m: p.size_m,
          mass_kg: p.mass_kg,
          rgba: p.rgba,
          mesh_asset: null,
        },
      ],
    });
    set({ selectedId: id });
    return id;
  },

  addServo: (s) => {
    const a = get().assembly;
    const err = gpioError(a, s.gpio_pin);
    if (err) throw new Error(err);
    const joint = uniqueJointName(a, s.joint_name);
    const id = uniqueId(a, `servo_${joint}`);
    const is180 = s.servo_model === 'mg90s_180';
    get().commit({
      ...a,
      servos: [
        ...a.servos,
        {
          id,
          joint_name: joint,
          servo_model: s.servo_model,
          gpio_pin: s.gpio_pin,
          mounting_sign: s.mounting_sign,
          parent_id: null,
          attach_site: null,
          pos_m: spawnPos(a, 0.01425),
          quat_wxyz: [1, 0, 0, 0],
          cal_180: is180 ? { ...DEFAULT_CAL_180, ...s.cal_180 } : null,
          cal_360: is180 ? null : { ...DEFAULT_CAL_360, ...s.cal_360 },
        },
      ],
    });
    set({ selectedId: id });
    return id;
  },

  updatePart: (id, patch) => {
    const a = get().assembly;
    if (patch.gpio_pin !== undefined) {
      const err = gpioError(a, patch.gpio_pin, id);
      if (err) throw new Error(err);
    }
    get().commit(
      mapPart(a, id, (p) => {
        if (isServo(p)) {
          const { size_m: _s, mass_kg: _m, rgba: _r, ...rest } = patch;
          return { ...p, ...rest };
        }
        const { joint_name: _j, gpio_pin: _g, mounting_sign: _ms, cal_180: _c1, cal_360: _c2, ...rest } = patch;
        return { ...p, ...rest };
      }),
    );
  },

  deletePart: (id) => {
    const a = get().assembly;
    if (!findPart(a, id)) return;
    const doomed = subtreeIds(a, id);
    get().commit({
      ...a,
      primitives: a.primitives.filter((p) => !doomed.has(p.id)),
      servos: a.servos.filter((s) => !doomed.has(s.id)),
    });
    set({ selectedId: null });
  },

  snapTo: (childId, parentId, site) => {
    const a = get().assembly;
    const parent = findPart(a, parentId);
    if (!parent || !findPart(a, childId)) throw new Error('Pick a part to attach to.');
    if (subtreeIds(a, childId).has(parentId)) throw new Error('A part cannot snap onto itself or one of its children.');
    const child = findPart(a, childId)!;
    const off = siteOffset(parent, site);
    // Rest the child's matching face on the site along the site normal.
    const n = off.map((v) => Math.sign(Math.round(v * 1e6))) as Vec3;
    const childHalf = isServo(child) ? [0.01125, 0.006, 0.01425] : null;
    const extent = (axis: number) => {
      if (childHalf) return childHalf[axis];
      const [r, h, c] = (child as { size_m: Vec3 }).size_m;
      const k = (child as { kind: PrimitiveKind }).kind;
      if (k === 'box') return [r, h, c][axis];
      if (k === 'sphere') return r;
      return axis === 2 ? h + (k === 'capsule' ? r : 0) : r;
    };
    const pos: Vec3 = [
      off[0] + n[0] * extent(0),
      off[1] + n[1] * extent(1),
      off[2] + n[2] * extent(2),
    ];
    get().commit(mapPart(a, childId, (p) => ({ ...p, parent_id: parentId, attach_site: site, pos_m: pos, quat_wxyz: [1, 0, 0, 0] })));
  },

  detach: (id) => {
    const a = get().assembly;
    const p = findPart(a, id);
    if (!p || !p.parent_id) return;
    // Compose full ancestor Matrix4/Quaternion chain (including servo horn_mount offset).
    const world = computeWorldTransform(a, id);
    get().commit(
      mapPart(a, id, (q) => ({
        ...q,
        parent_id: null,
        attach_site: null,
        pos_m: world.pos_m,
        quat_wxyz: world.quat_wxyz,
      })),
    );
  },
}));

export const selectCanUndo = (s: AssemblyState) => s.past.length > 0;
export const selectCanRedo = (s: AssemblyState) => s.future.length > 0;
