---
type: Entity
title: Pi0 Humanoid Preset (pi0_humanoid)
description: Bundled 8-DoF NinjaRobotPi0 biped preset with GPIO 20-27 hip/foot/shoulder/arm
  mapping, 9 STL meshes, root_z_m = 0.094 m, and 37 built-in movements (1,278 steps).
tags:
- entity
- pi0_humanoid
- humanoid
- preset
- biped
- stl
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-development-guide-v1
  resource: /references/development-guide.md
  title: Ninja Motion Lab Technical Developer Guide (DevelopmentGuide.md, v1)
  content_hash: sha256:b934377b66ae29ab55284156b04ac0e490c0adc3579fc1d91f2bfd1429c2286c
- id: src-20261125-prd-261124-v1
  resource: /references/prd-261124.md
  title: Ninja Motion Lab PRD 2026-11-24 (prd-261124-v1)
  content_hash: sha256:89d5645a040540b17bfce5ed5bce787722e97f9fac1a9d22b3a9e6e7fa90a565
- id: src-20261125-readme-v1
  resource: /references/readme.md
  title: Ninja Motion Lab User Manual (README.md, v1)
  content_hash: sha256:080fb7628357af9b011ba25ec0994b3deb45754ece962f634775e92153693d76
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:922e5c5d29cb07d68568532c0132a35ea13016a81eed4eac7a2243240b93dedb
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - 37 sequences / 1,278 steps, 9 STL meshes, GPIO 20-27 role map, root_z_m=0.094
    m, and open-loop biped tipping caveat match registered sources.
---

# Pi0 Humanoid Preset (`pi0_humanoid`)

## Overview

`pi0_humanoid` (`build_pi0_humanoid_assembly()` in `src/ninja_motion_lab/presets/__init__.py`) models the 8-DoF biped **NinjaRobotPi0 Humanoid** using 8 `mg90s_180` positional servos on BCM GPIO `20–27`, `root_z_m = 0.094` m, 9 STL meshes (`NinjaV5_*` torso and `SastukeV5_*` arms/shoulders/legs/feet in `presets/pi0_humanoid/assets/`), and **37 built-in sequences / 1,278 steps** from `humanoid_defaults.json`.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1][^src-20261125-readme-v1]

## Hardware GPIO Mapping & Built-In Sequences

| BCM GPIO | 40-Pin Header | Default Pi0 Humanoid Joint Role |
| :---: | :---: | :--- |
| `20` | `38` | Left Hip (`YL`) |
| `21` | `40` | Right Hip (`YR`) |
| `22` | `15` | Left Foot (`RL`) |
| `23` | `16` | Right Foot (`RR`) |
| `24` | `18` | Left Shoulder |
| `25` | `22` | Right Shoulder |
| `26` | `37` | Left Arm (`LA`) |
| `27` | `13` | Right Arm (`RA`) |

Table source: PRD GPIO assignment table.[^src-20261125-prd-261124-v1] All 37 sequences (1,278 steps), including `humanoid_home` and `humanoid_walk_forward`, are verified by `test_pi0_presets_import_exact_counts`.[^src-20261125-development-guide-v1]

## Physics Behavior & Open-Loop Biped Limitations

- **Spawn Height (`root_z_m = 0.094` m):** Configured with an explicit calibrated spawn height (`root_z_m = 0.094` m) so the Humanoid rests cleanly on the `z = 0` floor without mid-air drops or underground clipping.[^src-20261125-development-guide-v1]
- **Open-Loop Walk Caveat:** As documented in `README.md`, open-loop biped walking sequences such as `humanoid_walk_forward` can still tip over under real MuJoCo gravity because they lack closed-loop balance feedback; `Physics run` surfaces `fell_over` and marks `Sim: failed` so users detect instability before touching hardware.[^src-20261125-readme-v1][^src-20261125-development-guide-v1]

## Relationships

- [Pi0 Spider Preset](pi0-spider-preset.md)
- [MG90S Servo Actuators](mg90s-servo-actuators.md)
- [Physics Run & Servo Calibration Analysis](../analyses/physics-run-servo-calibration.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
