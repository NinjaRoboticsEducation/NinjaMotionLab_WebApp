import { useEffect, useRef, useState, type ComponentRef, type CSSProperties } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { GizmoHelper, GizmoViewcube, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useAssemblyStore } from '../../store/assemblyStore';
import { useLabStore } from '../../store/labStore';
import { useUiStore } from '../../store/uiStore';
import { ArrowTri, CubeIcon, DotIcon, OrbitArrow } from '../ui/icons';
import { RobotScene, StudioFloor } from './RobotScene';

// MuJoCo uses Z-up; align Three.js default up vector once at module load.
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

type CameraCmd = { dir: 'left' | 'right' | 'up' | 'down' | 'rollL' | 'rollR' | 'home'; seq: number } | null;

function CameraRig({ cmd }: { cmd: CameraCmd }) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);
  const { camera } = useThree();

  useEffect(() => {
    if (!cmd || !controlsRef.current) return;
    const ctrl = controlsRef.current;
    const offset = camera.position.clone().sub(ctrl.target);
    const sph = new THREE.Spherical().setFromVector3(new THREE.Vector3(offset.x, offset.z, offset.y));
    const step = Math.PI / 6;

    if (cmd.dir === 'home') {
      camera.position.set(0.32, -0.32, 0.24);
      ctrl.target.set(0, 0, 0.04);
      ctrl.update();
      return;
    }

    if (cmd.dir === 'left' || cmd.dir === 'rollL') sph.theta -= step;
    if (cmd.dir === 'right' || cmd.dir === 'rollR') sph.theta += step;
    if (cmd.dir === 'up') sph.phi = Math.max(0.15, sph.phi - step);
    if (cmd.dir === 'down') sph.phi = Math.min(Math.PI - 0.15, sph.phi + step);

    const next = new THREE.Vector3().setFromSpherical(sph);
    camera.position.set(ctrl.target.x + next.x, ctrl.target.y + next.z, ctrl.target.z + next.y);
    ctrl.update();
  }, [cmd, camera]);

  return <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} target={[0, 0, 0.04]} />;
}

export function Viewport() {
  const leftPanel = useUiStore((s) => s.leftPanel);
  const rightOpen = useUiStore((s) => s.rightOpen);
  const ortho = useUiStore((s) => s.orthographic);
  const toggleOrtho = useUiStore((s) => s.toggleOrtho);

  const builderAssembly = useAssemblyStore((s) => s.assembly);
  const select = useAssemblyStore((s) => s.select);

  const profileId = useLabStore((s) => s.profileId);
  const presetAssembly = useLabStore((s) => s.presetAssembly);
  const snapshot = useLabStore((s) => s.snapshot);
  const previewTargets = useLabStore((s) => s.previewTargets);

  const [cmd, setCmd] = useState<CameraCmd>(null);

  const nudge = (dir: NonNullable<CameraCmd>['dir']) => {
    setCmd((prev) => ({ dir, seq: (prev?.seq ?? 0) + 1 }));
  };

  const isSimIdle = !snapshot?.state || snapshot.state === 'idle';
  const editable = leftPanel === 'build' && isSimIdle;
  const activeAssembly = editable
    ? builderAssembly
    : profileId === 'custom_assembly'
      ? builderAssembly
      : (presetAssembly ?? builderAssembly);
  const rightOffset = rightOpen ? 327 : 0;

  return (
    <div className="viewport" aria-label="3D robot viewport">
      <Canvas
        dpr={[1, 1.5]}
        shadows
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        onPointerMissed={() => editable && select(null)}
      >
        <color attach="background" args={['#424345']} />
        {ortho ? (
          <OrthographicCamera makeDefault position={[0.32, -0.32, 0.24]} zoom={1600} near={-5} far={20} up={[0, 0, 1]} />
        ) : (
          <PerspectiveCamera makeDefault position={[0.32, -0.32, 0.24]} fov={40} near={0.005} far={20} up={[0, 0, 1]} />
        )}

        <ambientLight intensity={0.65} />
        <directionalLight position={[0.6, -0.5, 1.0]} intensity={1.1} castShadow />
        <directionalLight position={[-0.5, 0.6, 0.5]} intensity={0.45} />

        <StudioFloor />
        <RobotScene
          assembly={activeAssembly}
          editable={editable}
          snapshot={snapshot}
          previewTargets={previewTargets}
        />

        <CameraRig cmd={cmd} />

        <GizmoHelper alignment="top-right" margin={[rightOffset + 116, 112]}>
          <GizmoViewcube
            color="#92959b"
            strokeColor="#54575d"
            textColor="#2d3036"
            hoverColor="#2473c5"
            opacity={0.96}
            faces={['RIGHT', 'LEFT', 'BACK', 'FRONT', 'TOP', 'BOTTOM']}
          />
        </GizmoHelper>
      </Canvas>

      {/* Orbit / roll / home / ortho-perspective controls framing the ViewCube */}
      <div
        className="viewcube"
        style={{ '--right-offset': `${rightOffset}px` } as CSSProperties}
        role="group"
        aria-label="Camera orientation controls"
      >
        <button type="button" className="viewcube__up" onClick={() => nudge('up')} aria-label="Orbit camera up">
          <ArrowTri dir="up" />
        </button>
        <button type="button" className="viewcube__down" onClick={() => nudge('down')} aria-label="Orbit camera down">
          <ArrowTri dir="down" />
        </button>
        <button type="button" className="viewcube__left" onClick={() => nudge('left')} aria-label="Orbit camera left">
          <ArrowTri dir="left" />
        </button>
        <button type="button" className="viewcube__right" onClick={() => nudge('right')} aria-label="Orbit camera right">
          <ArrowTri dir="right" />
        </button>
        <button type="button" className="viewcube__orbit-l" onClick={() => nudge('rollL')} aria-label="Rotate view counter-clockwise">
          <OrbitArrow />
        </button>
        <button type="button" className="viewcube__orbit-r" onClick={() => nudge('rollR')} aria-label="Rotate view clockwise">
          <OrbitArrow flip />
        </button>
        <button type="button" className="viewcube__home" onClick={() => nudge('home')} aria-label="Reset camera view" title="Reset view">
          <DotIcon />
        </button>
        <button
          type="button"
          className="viewcube__ortho"
          aria-pressed={ortho}
          onClick={toggleOrtho}
          aria-label={ortho ? 'Switch to perspective projection' : 'Switch to orthographic projection'}
          title={ortho ? 'Orthographic (click for Perspective)' : 'Perspective (click for Orthographic)'}
        >
          <CubeIcon />
        </button>
      </div>
    </div>
  );
}
