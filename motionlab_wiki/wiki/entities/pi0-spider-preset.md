---
type: Entity
title: Pi0 Spider Preset (pi0_spider)
description: Bundled 8-DoF NinjaRobotPi0 quadruped preset with GPIO 20-27 leg/foot
  mapping, 8 STL meshes, root_z_m = 0.049 m spawn height, and 20 built-in movements
  (566 steps).
tags:
- entity
- pi0_spider
- spider
- preset
- quadruped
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
  target_hash: sha256:ce99f42106172c6cf0d594c56316f41a33005963d71a0c8cb450d4a46c210c15
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - 20 sequences / 566 steps, 8 STL meshes, GPIO 20-27 role map, root_z_m=0.049 m,
    and 20.9x RTF benchmark match registered sources after removing un-sourced prior
    numbers.
---

# Pi0 Spider Preset (`pi0_spider`)

## Overview

`pi0_spider` (`build_pi0_spider_assembly()` in `src/ninja_motion_lab/presets/__init__.py`) is the default startup preset in Ninja Motion Lab, modeling the 8-DoF quadruped **NinjaRobotPi0 Spider** with 8 `mg90s_180` positional servos on BCM GPIO `20–27`, `root_z_m = 0.049` m, 8 STL meshes (`NinjaV5_*` torso and `SpiderV5_*` legs/feet in `presets/pi0_spider/assets/`), and **20 built-in sequences / 566 steps** imported from `spider_defaults.json`.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1][^src-20261125-readme-v1]

## Hardware GPIO Mapping & Built-In Sequences

| BCM GPIO | 40-Pin Header | Default Pi0 Spider Joint Role |
| :---: | :---: | :--- |
| `20` | `38` | Rear-Left Leg (`L1`) |
| `21` | `40` | Rear-Left Foot (`F1`) |
| `22` | `15` | Rear-Right Foot (`F2`) |
| `23` | `16` | Rear-Right Leg (`L2`) |
| `24` | `18` | Front-Left Foot (`F0`) |
| `25` | `22` | Front-Left Leg (`L0`) |
| `26` | `37` | Front-Right Foot (`F3`) |
| `27` | `13` | Front-Right Leg (`L3`) |

Table source: PRD GPIO assignment table.[^src-20261125-prd-261124-v1] Representative sequences include `spider_home`, `spider_walk_forward`, and `spider_dance`, imported losslessly with exact signed degrees and `600°/s` S/M/F timing (`test_pi0_presets_import_exact_counts`).[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

## Physics Behavior & Calibration Notes

- **Spawn Height (`root_z_m = 0.049` m):** Configured with an explicit calibrated spawn height (`root_z_m = 0.049` m) so Spider rests cleanly on the `z = 0` floor without mid-air drops or underground clipping.[^src-20261125-development-guide-v1]
- **Radian Range & Benchmark:** Compiling with `compiler.degree = False` and calibrated [MG90S Servo Actuators](mg90s-servo-actuators.md) dynamics enables full `±90°` joint tracking across `spider_walk_forward` and `spider_dance`, while `test_headless_8_servo_mujoco_rtf_benchmark` achieves `20.9x` RTF (`0.0959 s` wall time for `2.00 s` simulated `spider_walk_forward`).[^src-20261125-development-guide-v1]

## Relationships

- [Pi0 Humanoid Preset](pi0-humanoid-preset.md)
- [MG90S Servo Actuators](mg90s-servo-actuators.md)
- [Physics Run & Servo Calibration Analysis](../analyses/physics-run-servo-calibration.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
