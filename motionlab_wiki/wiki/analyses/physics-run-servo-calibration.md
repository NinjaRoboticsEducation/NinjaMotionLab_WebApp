---
type: Analysis
title: 'Analysis: Physics Run Stabilization & MG90S Calibration'
description: Compares the initial 2026-11-24 MuJoCo MG90S parameters against the calibrated
  compiler.degree=False, tuned actuator dynamics, and spawn-height fixes.
tags:
- analysis
- physics
- calibration
- compiler-degree
- mg90s
- root-z
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-prd-261124-v1
  resource: /references/prd-261124.md
  title: Ninja Motion Lab PRD 2026-11-24 (prd-261124-v1)
  content_hash: sha256:89d5645a040540b17bfce5ed5bce787722e97f9fac1a9d22b3a9e6e7fa90a565
- id: src-20261125-implementation-plan-261124-v1
  resource: /references/implementation-plan-261124.md
  title: Ninja Motion Lab Implementation Plan 2026-11-24 (implementation-plan-261124-v1)
  content_hash: sha256:5690aa4b0198ff0eb0e1a156b3a6537f153e6ab06166a4b788e883749ba6668a
- id: src-20261125-development-guide-v1
  resource: /references/development-guide.md
  title: Ninja Motion Lab Technical Developer Guide (DevelopmentGuide.md, v1)
  content_hash: sha256:b934377b66ae29ab55284156b04ac0e490c0adc3579fc1d91f2bfd1429c2286c
- id: src-20261125-readme-v1
  resource: /references/readme.md
  title: Ninja Motion Lab User Manual (README.md, v1)
  content_hash: sha256:080fb7628357af9b011ba25ec0994b3deb45754ece962f634775e92153693d76
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:7c2b002cf588ec0044ca01939dc842cf0fcf6dda1c6414778d0735fc8b27f118
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Reconciles 261124 PRD/Implementation draft constants against DevelopmentGuide.md
    calibrated values, noting estimated parameters and open-loop biped fall behavior.
---

# Analysis: Physics Run Stabilization & MG90S Calibration

## Question

Why did early MuJoCo parameters from the 2026-11-24 specification require recalibration, and what exact compiler, actuator, and spawn-height settings govern the current Physics Run?[^src-20261125-prd-261124-v1][^src-20261125-development-guide-v1]

## Analysis

### 1. Eliminating Double Degree-to-Radian Conversion (`compiler.degree = False`)

`MjSpec()` defaults to `compiler.degree = True`.[^src-20261125-development-guide-v1] When radian joint limits (`[-pi/2, +pi/2]` for `±90°`) are supplied without disabling degree mode, MuJoCo converts radians a second time into ~`±1.57°`.[^src-20261125-development-guide-v1] Setting **`spec.compiler.degree = False`** in `compile_assembly()` and **`sub.compiler.degree = False`** in `_build_mg90s_subspec()` ensures both hinge `range` and actuator `ctrlrange` compile in exact radians, verified by `test_compiled_hinge_joint_ranges_are_in_exact_radians` and `test_physics_spider_walk_and_custom_servo_track_past_20_deg`.[^src-20261125-development-guide-v1]

### 2. MG90S Dynamics Parameter Shift (`261124` Spec vs. Verified Code)

| Parameter | 2026-11-24 PRD / Plan Draft | Verified Implementation (`catalog.py` / `DevelopmentGuide.md`) | Physical Effect |
| :--- | :--- | :--- | :--- |
| `compiler.degree` | Not explicitly set in 261124 reference snippet | `False` on both `spec` and `sub` | Preserves full `[-pi/2, +pi/2]` hinge range |
| `MG90S_ARMATURE` | `0.001` kg·m² | `5e-5` kg·m² | Avoids excessive reflected rotor inertia |
| `MG90S_PASSIVE_DAMPING` | `0.008` (plan reference) | `0.001` | Reduces passive viscous drag |
| `MG90S_180_KP` | `2.5` | `3.5` | Tighter positional tracking within `±0.18 N·m` stall torque |
| `MG90S_180_DAMPRATIO` | `1.0` | `0.6` | Responsive step tracking without over-damping |
| `MG90S_360_KV` | `0.05` | `0.05` | Unchanged continuous-rotation velocity gain |

Sources: `PRD_261124.md` Section 6.1, `Implemetation_261124.md` Section 3.1, and `DevelopmentGuide.md` Sections 1.3 and 5.3.[^src-20261125-prd-261124-v1][^src-20261125-implementation-plan-261124-v1][^src-20261125-development-guide-v1]

### 3. Floor-Resting Spawn Heights (`root_z_m`)

In `presets/__init__.py`, `pi0_spider` supplies `root_z_m = 0.049` m and `pi0_humanoid` supplies `root_z_m = 0.094` m so presets rest cleanly on the `z = 0` floor without mid-air drops or underground clipping.[^src-20261125-development-guide-v1] For custom assemblies (`root_z_m=None`), `_compute_min_geom_z(model)` inspects non-plane geoms at `qpos0` and sets `safe_root_z = round(max(0.005, -min_z + 0.0015), 5)` m.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

## Conclusion

Combining `compiler.degree = False` on both root and servo sub-specs, calibrated MG90S dynamics, and floor-resting `root_z_m` calculation enables accurate `±90°` joint tracking across `Pi0 Spider`, `Pi0 Humanoid`, and custom `MG90S` robots.[^src-20261125-development-guide-v1][^src-20261125-readme-v1] Two caveats remain: (1) MG90S physics parameters remain `estimated` until physically measured via system identification, and (2) open-loop biped walks such as `humanoid_walk_forward` can still tip over under real gravity without balance feedback, which `Physics run` reports via `fell_over` and `Sim: failed`.[^src-20261125-prd-261124-v1][^src-20261125-readme-v1]

[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
[^src-20261125-implementation-plan-261124-v1]: Phased Implementation Plan (`DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md`, staged snapshot `raw/notes/implementation-plan-261124-v1.md`).
[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
