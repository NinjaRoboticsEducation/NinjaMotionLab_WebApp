import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { TransformControls } from '@react-three/drei';
import type { Part, Primitive, Quat, RobotAssembly, Servo, SimStatusSnapshot, Vec3 } from '../../api/types';
import { allParts, isServo, SERVO_HALF_M, siteNames, siteOffset } from '../../lib/assembly';
import { degToRad, round } from '../../lib/units';
import { useAssemblyStore } from '../../store/assemblyStore';
import { useUiStore, type Tool } from '../../store/uiStore';

const toQuat = (q: Quat): [number, number, number, number] => [q[1], q[2], q[3], q[0]];
const toColor = (rgba: [number, number, number, number]) => new THREE.Color(rgba[0], rgba[1], rgba[2]);

/** Studio ground grid on XY (Z-up) with Red X-axis, Green Y-axis, and 3D origin cursor. */
export function StudioFloor() {
  const { minor, major, xAxis, yAxis, cursor } = useMemo(() => {
    const size = 2.0;
    const step = 0.05;
    const minorPts: number[] = [];
    const majorPts: number[] = [];
    const count = Math.round(size / step);
    for (let i = -count; i <= count; i++) {
      if (i === 0) continue;
      const v = i * step;
      const arr = i % 5 === 0 ? majorPts : minorPts;
      arr.push(-size, v, 0, size, v, 0);
      arr.push(v, -size, 0, v, size, 0);
    }
    const mk = (pts: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return g;
    };
    const ringPts: number[] = [];
    const r = 0.012;
    for (let i = 0; i < 32; i++) {
      const a0 = (i / 32) * Math.PI * 2;
      const a1 = ((i + 1) / 32) * Math.PI * 2;
      ringPts.push(Math.cos(a0) * r, Math.sin(a0) * r, 0.001, Math.cos(a1) * r, Math.sin(a1) * r, 0.001);
    }
    return {
      minor: mk(minorPts),
      major: mk(majorPts),
      xAxis: mk([-size, 0, 0.0004, size, 0, 0.0004]),
      yAxis: mk([0, -size, 0.0004, 0, size, 0.0004]),
      cursor: mk(ringPts),
    };
  }, []);

  return (
    <group name="studio-floor">
      <lineSegments geometry={minor}>
        <lineBasicMaterial color="#4c4d50" />
      </lineSegments>
      <lineSegments geometry={major}>
        <lineBasicMaterial color="#5a5b5e" />
      </lineSegments>
      <lineSegments geometry={xAxis}>
        <lineBasicMaterial color="#c8364a" />
      </lineSegments>
      <lineSegments geometry={yAxis}>
        <lineBasicMaterial color="#5c9e1c" />
      </lineSegments>
      <lineSegments geometry={cursor}>
        <lineBasicMaterial color="#e04f5f" />
      </lineSegments>
    </group>
  );
}

function PrimitiveMesh({ part, selected }: { part: Primitive; selected: boolean }) {
  const color = useMemo(() => toColor(part.rgba), [part.rgba]);
  const [a, b, c] = part.size_m;
  const needsZUpAlign = part.kind === 'cylinder' || part.kind === 'capsule';
  return (
    <mesh castShadow receiveShadow rotation={needsZUpAlign ? [Math.PI / 2, 0, 0] : [0, 0, 0]}>
      {part.kind === 'box' && <boxGeometry args={[a * 2, b * 2, c * 2]} />}
      {part.kind === 'sphere' && <sphereGeometry args={[a, 24, 18]} />}
      {part.kind === 'cylinder' && (
        <cylinderGeometry args={[a, a, b * 2, 24]} />
      )}
      {part.kind === 'capsule' && <capsuleGeometry args={[a, b * 2, 12, 20]} />}
      <meshStandardMaterial
        color={color}
        roughness={0.55}
        metalness={0.12}
        emissive={selected ? '#2473c5' : '#000000'}
        emissiveIntensity={selected ? 0.35 : 0}
      />
    </mesh>
  );
}

function ServoHornMesh({ is180 }: { is180: boolean }) {
  return (
    <>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.003, 0.003, 0.005, 16]} />
        <meshStandardMaterial color="#c8cdd4" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0.007, 0, 0.002]}>
        <boxGeometry args={[0.016, 0.0045, 0.002]} />
        <meshStandardMaterial color={is180 ? '#f0f3f7' : '#f3c77c'} roughness={0.4} />
      </mesh>
    </>
  );
}

function ServoMesh({
  part,
  selected,
  angleRad,
  hideHorn = false,
}: {
  part: Servo;
  selected: boolean;
  angleRad: number;
  hideHorn?: boolean;
}) {
  const [hx, hy, hz] = SERVO_HALF_M;
  const is180 = part.servo_model === 'mg90s_180';
  return (
    <group>
      {/* MG90S stator body */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[hx * 2, hy * 2, hz * 2]} />
        <meshStandardMaterial
          color={is180 ? '#2b394f' : '#3a2d4c'}
          roughness={0.45}
          metalness={0.25}
          emissive={selected ? '#2473c5' : '#000000'}
          emissiveIntensity={selected ? 0.4 : 0}
        />
      </mesh>
      {/* Mounting flange ears */}
      <mesh position={[0, 0, hz * 0.35]} castShadow>
        <boxGeometry args={[hx * 2.85, hy * 2, 0.0025]} />
        <meshStandardMaterial color="#1d2636" roughness={0.5} />
      </mesh>
      {/* Rotating shaft + white horn */}
      {!hideHorn && (
        <group position={[0, 0, hz + 0.002]} rotation={[0, 0, angleRad * part.mounting_sign]}>
          <ServoHornMesh is180={is180} />
        </group>
      )}
    </group>
  );
}

function SnapSiteDots({ part }: { part: Part }) {
  const sites = useMemo(() => siteNames(part).map((s) => ({ name: s, pos: siteOffset(part, s) })), [part]);
  return (
    <group>
      {sites.map((s) => (
        <mesh key={s.name} position={s.pos}>
          <sphereGeometry args={[0.0025, 10, 10]} />
          <meshBasicMaterial color="#8cc4ff" />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Renders either the live MuJoCo `snapshot.bodies` world poses or the local
 * assembly hierarchy with interactive `TransformControls`.
 */
export function RobotScene({
  assembly,
  editable,
  snapshot,
  previewTargets,
}: {
  assembly: RobotAssembly | null;
  editable: boolean;
  snapshot: SimStatusSnapshot | null;
  previewTargets: Record<string, number>;
}) {
  const selectedId = useAssemblyStore((s) => s.selectedId);
  const select = useAssemblyStore((s) => s.select);
  const updatePart = useAssemblyStore((s) => s.updatePart);
  const tool: Tool = useUiStore((s) => s.tool);

  const selectedRef = useRef<THREE.Group | null>(null);

  const parts = useMemo(() => (assembly ? allParts(assembly) : []), [assembly]);
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Part[]>();
    for (const p of parts) {
      const k = p.parent_id ?? null;
      const list = map.get(k) ?? [];
      list.push(p);
      map.set(k, list);
    }
    return map;
  }, [parts]);

  const jointAngle = (s: Servo): number => {
    const live = snapshot?.joints?.find((j) => j.gpio === s.gpio_pin);
    if (live) return live.observed_rad;
    const deg = previewTargets[String(s.gpio_pin)];
    return deg !== undefined ? degToRad(deg) : 0;
  };

  const hasLiveBodies = !!snapshot?.bodies && Object.keys(snapshot.bodies).length > 0 && !editable;

  const commitTransform = () => {
    if (!editable || !selectedId || !selectedRef.current) return;
    const obj = selectedRef.current;
    const part = parts.find((p) => p.id === selectedId);
    if (!part) return;
    if (tool === 'move') {
      updatePart(selectedId, {
        pos_m: [round(obj.position.x, 4), round(obj.position.y, 4), round(obj.position.z, 4)],
      });
    } else if (tool === 'rotate') {
      const q = obj.quaternion;
      updatePart(selectedId, {
        quat_wxyz: [round(q.w, 6), round(q.x, 6), round(q.y, 6), round(q.z, 6)],
      });
    } else if (tool === 'scale' && !isServo(part)) {
      const sx = Math.max(0.1, obj.scale.x);
      const sy = Math.max(0.1, obj.scale.y);
      const sz = Math.max(0.1, obj.scale.z);
      const next: Vec3 =
        part.kind === 'box'
          ? [round(part.size_m[0] * sx, 4), round(part.size_m[1] * sy, 4), round(part.size_m[2] * sz, 4)]
          : part.kind === 'sphere'
            ? [round(part.size_m[0] * Math.max(sx, sy, sz), 4), 0, 0]
            : [round(part.size_m[0] * Math.max(sx, sy), 4), round(part.size_m[1] * sz, 4), 0];
      obj.scale.set(1, 1, 1);
      updatePart(selectedId, { size_m: next });
    }
  };

  // Studio starter cube when no parts exist yet (matches NinjaMotionLab.png)
  if (parts.length === 0) {
    return (
      <mesh position={[0, 0, 0.035]} castShadow receiveShadow>
        <boxGeometry args={[0.07, 0.07, 0.07]} />
        <meshStandardMaterial color="#8c9096" roughness={0.6} metalness={0.08} />
      </mesh>
    );
  }

  // Live world-frame bodies from MuJoCo /ws/sim
  if (hasLiveBodies) {
    return (
      <group name="robot-live">
        {parts.map((p) => {
          const pose = snapshot!.bodies[p.id] ?? (!p.parent_id ? snapshot!.bodies.robot_root : undefined);
          const pos: Vec3 = pose ? pose.pos : p.pos_m;
          const quat: Quat = pose ? pose.quat : p.quat_wxyz;
          const rotorPose = isServo(p) ? snapshot!.bodies[`${p.id}_rotor`] : undefined;
          return (
            <group key={p.id}>
              <group position={pos} quaternion={toQuat(quat)}>
                {isServo(p) ? (
                  <ServoMesh part={p} selected={false} angleRad={jointAngle(p)} hideHorn={!!rotorPose} />
                ) : (
                  <PrimitiveMesh part={p} selected={false} />
                )}
              </group>
              {isServo(p) && rotorPose && (
                <group position={rotorPose.pos} quaternion={toQuat(rotorPose.quat)}>
                  <ServoHornMesh is180={p.servo_model === 'mg90s_180'} />
                </group>
              )}
            </group>
          );
        })}
      </group>
    );
  }

  // Hierarchical editable builder tree
  const renderNode = (p: Part) => {
    const sel = editable && p.id === selectedId;
    const kids = childrenByParent.get(p.id) ?? [];
    return (
      <group
        key={p.id}
        ref={sel ? selectedRef : undefined}
        position={p.pos_m}
        quaternion={toQuat(p.quat_wxyz)}
        onClick={(e) => {
          if (!editable) return;
          e.stopPropagation();
          select(p.id);
        }}
      >
        {isServo(p) ? (
          <ServoMesh part={p} selected={sel} angleRad={jointAngle(p)} />
        ) : (
          <PrimitiveMesh part={p} selected={sel} />
        )}
        {sel && <SnapSiteDots part={p} />}
        {kids.map(renderNode)}
      </group>
    );
  };

  const roots = childrenByParent.get(null) ?? [];
  const gizmoMode = tool === 'move' ? 'translate' : tool === 'rotate' ? 'rotate' : tool === 'scale' ? 'scale' : null;
  const selectedPart = parts.find((p) => p.id === selectedId);
  const showGizmo = editable && !!gizmoMode && !!selectedRef.current && !(gizmoMode === 'scale' && selectedPart && isServo(selectedPart));

  return (
    <group name="robot-tree">
      {roots.map(renderNode)}
      {showGizmo && selectedRef.current && (
        <TransformControls object={selectedRef.current} mode={gizmoMode} onMouseUp={commitTransform} />
      )}
    </group>
  );
}
