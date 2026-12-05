---
type: Concept
title: 3D Robot Builder & Procedural MjSpec Compiler
description: Interactive Three.js robot builder, mandatory BCM GPIO 20-27 servo creation
  modal, tree validation, and procedural MuJoCo MjSpec/MjVfs compilation with compiler.degree
  = False.
tags:
- builder
- mjspec
- mjvfs
- compiler-degree
- threejs
- gpio
- calibration
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-development-guide-v1
  resource: /references/development-guide.md
  title: Ninja Motion Lab Technical Developer Guide (DevelopmentGuide.md, v1)
  content_hash: sha256:b934377b66ae29ab55284156b04ac0e490c0adc3579fc1d91f2bfd1429c2286c
- id: src-20261125-readme-v1
  resource: /references/readme.md
  title: Ninja Motion Lab User Manual (README.md, v1)
  content_hash: sha256:080fb7628357af9b011ba25ec0994b3deb45754ece962f634775e92153693d76
- id: src-20261125-prd-261124-v1
  resource: /references/prd-261124.md
  title: Ninja Motion Lab PRD 2026-11-24 (prd-261124-v1)
  content_hash: sha256:89d5645a040540b17bfce5ed5bce787722e97f9fac1a9d22b3a9e6e7fa90a565
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:3995aea9baf13f035b2badc516cc43ad3c501a7abae4629324c214994a31f3ab
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Builder controls, GPIO 20-27 modal bounds, compiler.degree=False, copy_during_attach=True,
    MjVfs loading, and _compute_min_geom_z match registered sources.
---

# 3D Robot Builder & Procedural `MjSpec` Compiler

## Interactive 3D Authoring & Scene Controls

The left `Build` drawer (`BuildPanel.tsx`, `Inspector.tsx`) and `useAssemblyStore` (`frontend/src/store/assemblyStore.ts`, `HISTORY_LIMIT = 100`) let users assemble `nml.assembly/1.0` robots from four primitives (`Box`, `Sphere`, `Capsule`, `Cylinder`) and two servo modules (`mg90s_180` positional, `mg90s_360` continuous) with units displayed in `mm`/`g`/`deg` and stored in SI `m`/`kg`/`rad`.[^src-20261125-readme-v1][^src-20261125-development-guide-v1]

- **Gizmos & Hierarchy:** Keyboard shortcuts switch `Select` (`Q`), `Move` (`W`), `Rotate` (`E`), `Scale` (`R`, disabled on servos), `Snap To` (`S` onto `top`/`bottom`/`front`/`back`/`left`/`right`/`center` or servo `mount_bottom`/`mount_side_L`/`mount_side_R`/`horn_mount`), `Detach` (`D`, calling `computeWorldTransform()` with `THREE.Matrix4` composition across parent chains and `MG90S_SHAFT_OFFSET_M` so world position and quaternion remain intact), `Delete`, and `Undo`/`Redo`.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- **Z-Up Coordinate Parity:** `Viewport.tsx` sets `THREE.Object3D.DEFAULT_UP.set(0, 0, 1)` to match MuJoCo, and `PrimitiveMesh` applies `rotation={[Math.PI / 2, 0, 0]}` internally for `cylinder` and `capsule` primitives so builder tree mode and live physics body mode align identically.[^src-20261125-development-guide-v1]
- **Live Simulation Rendering:** `Viewport.tsx` sets `editable = leftPanel === 'build' && isSimIdle`, so compiled custom robots switch cleanly to live streamed `snapshot.bodies` poses (including `_rotor` bodies) during simulation playback.[^src-20261125-development-guide-v1]

## Mandatory BCM GPIO `20–27` Servo Modal & Validation

Adding any servo triggers `ServoModal.tsx` (mandated by PRD Section 6.1C), which enforces unique assignment from `PI0_SERVO_GPIO_TO_HEADER` (`20->38`, `21->40`, `22->15`, `23->16`, `24->18`, `25->22`, `26->37`, `27->13`), joint name uniqueness, mounting sign (`+1`/`-1`), and inline validation via `calibrationFieldErrors()` (`frontend/src/lib/calibration.ts`) mirroring `schemas/assembly.py` bounds (`angle_min_deg >= -90`, `angle_center_deg` in `[-45, 45]`, `angle_max_deg <= 90`, integer pulses and `speed_percent` for `180°`; `stop_pulse_us` in `[1350, 1650]`, `max_rad_s` in `(0.5, 20.0]` for `360°`).[^src-20261125-prd-261124-v1][^src-20261125-development-guide-v1][^src-20261125-readme-v1] `BuildPanel.tsx` also validates non-blank `Robot Name` inline with `aria-invalid` and focus.[^src-20261125-development-guide-v1]

## Procedural `MjSpec`, `compiler.degree = False` & `MjVfs`

`validate_assembly_tree` (`builder/tree_validator.py`) checks safe relative mesh paths (rejecting `:`, `\`, absolute paths, and `..`) and runs three-color DFS cycle detection before `compile_assembly(assembly, mesh_blobs=None, *, root_z_m=None, timestep_s=0.002)` (`builder/mjspec_compiler.py`) compiles the physics model:[^src-20261125-development-guide-v1]

- **Explicit Radian Mode (`compiler.degree = False`):** Both `compile_assembly()` (`spec.compiler.degree = False`) and `_build_mg90s_subspec()` (`sub.compiler.degree = False`) disable MuJoCo's default `degree = True` mode so hinge `range` (`[math.radians(angle_min_deg), math.radians(angle_max_deg)]`) and actuator `ctrlrange` compile directly in radians without double conversion.[^src-20261125-development-guide-v1]
- **Composite Sub-Spec Attachment:** `_build_mg90s_subspec` creates `stator` (`0.85 * 0.0134 kg`) and `rotor` (`0.15 * 0.0134 kg`) bodies with `sub.copy_during_attach = True`, attached via `spec.attach(sub, prefix=f"{node.joint_name}_", site=mount_site)` in topological parent-before-child order.[^src-20261125-development-guide-v1]
- **In-Memory `MjVfs` Meshes:** Bundled or custom `.stl` bytes are mounted inside `with mujoco.MjVfs() as vfs:` (`vfs[rel_path] = blob`) and compiled via `spec.compile(vfs=vfs)` without temporary XML/mesh disk writes.[^src-20261125-development-guide-v1]
- **Automatic Floor-Resting `root_z_m`:** When `root_z_m is None` (custom builds in `/api/builder/compile`, `/api/package/import`, and `LabToolContext`), `compile_assembly()` compiles initially at `z = 0.0`, measures the lowest non-plane geom Z coordinate via `_compute_min_geom_z(model)`, and re-compiles at `round(max(0.005, -min_z + 0.0015), 5)` m so custom robots spawn resting on the `z = 0` floor.[^src-20261125-development-guide-v1]

## Related Pages

- [MG90S Servo Actuators](../entities/mg90s-servo-actuators.md)
- [Physics Simulation & Trajectories](physics-simulation-and-trajectories.md)
- [Physics Run & Servo Calibration Analysis](../analyses/physics-run-servo-calibration.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
