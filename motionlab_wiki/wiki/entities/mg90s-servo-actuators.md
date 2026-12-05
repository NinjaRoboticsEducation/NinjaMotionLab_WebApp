---
type: Entity
title: MG90S Servo Actuators (180° Positional & 360° Continuous)
description: Physical dimensions, stall torque, speed specs, calibration schemas,
  snap sites, and calibrated MuJoCo MjSpec parameters for mg90s_180 and mg90s_360.
tags:
- entity
- mg90s
- servo
- actuator
- mjspec
- calibration
- gpio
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
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:3a18d2024156e514785afea84c1b1d5f69692e48db5c3e53acca8a3650cf5a02
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - MG90S physical specs, Section 5.3 constants, and calibration bounds match registered
    sources; explicitly notes MuJoCo parameters remain labeled estimated until system
    ID.
---

# MG90S Servo Actuators (`mg90s_180` & `mg90s_360`)

## Overview

Ninja Motion Lab models two **MG90S** micro-servo variants (`src/ninja_motion_lab/builder/catalog.py`, `mjspec_compiler.py`, `schemas/assembly.py`): **`mg90s_180`** (positional joint, `[-90°, +90°]`) and **`mg90s_360`** (continuous-rotation wheel/drive joint, velocity-controlled).[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1] Both share a `22.5 × 12.0 × 28.5 mm` housing (`32.5 mm` mounting flange span), `13.4 g` total mass (`85%` stator / `15%` rotor), `0.18 N·m` stall torque (`~1.8 kgf·cm` @ 4.8 V), `~10.5 rad/s` (`600°/s` = `0.10 s / 60°`) unloaded speed, and four snap sites (`mount_bottom`, `mount_side_L`, `mount_side_R`, `horn_mount`).[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

## Verified MuJoCo `MjSpec` Constants (`DevelopmentGuide.md` Section 5.3)

| Parameter | Verified Constant / Value | MuJoCo Mapping (`compiler.degree = False`) |
| :--- | :--- | :--- |
| Housing / Flange | `MG90S_HOUSING_HALF_M = (0.01125, 0.0060, 0.01425)`, `MG90S_FLANGE_HALF_M = (0.01625, 0.0060, 0.00125)` | `stator` housing and flange box geoms (`pos=[0, 0, 0.006]`) |
| Shaft Offset / Mass | `MG90S_SHAFT_OFFSET_M = (0.0055, 0.0, 0.0155)`, `MG90S_MASS_KG = 0.0134` | Child `rotor` offset; `0.85` stator / `0.15` rotor split |
| Stall Torque | `MG90S_STALL_TORQUE_NM = 0.18` | `act.forcerange = [-0.18, 0.18]` N·m |
| Rotor Armature & Damping | `MG90S_ARMATURE = 5e-5`, `MG90S_PASSIVE_DAMPING = 0.001` | `joint armature=5e-5`, `damping=0.001` |
| `180°` Position Actuator | `MG90S_180_KP = 3.5`, `MG90S_180_DAMPRATIO = 0.6` | `set_to_position(kp=3.5, dampratio=0.6)`, `ctrlrange=[lo_rad, hi_rad]` |
| `360°` Velocity Actuator | `MG90S_360_KV = 0.05`, `max_rad_s = 10.5` | `set_to_velocity(kv=0.05)`, `ctrlrange=[-max_rad_s, max_rad_s]` |

Table source: `DevelopmentGuide.md` Section 5.3.[^src-20261125-development-guide-v1] Note that these parameters are marked `estimated` until measured via physical system identification.[^src-20261125-prd-261124-v1]

## Calibration & Export Constraints

- **`ServoCalibration180`:** `angle_min_deg` `[-90, 0]`, `angle_center_deg` `[-45, 45]`, `angle_max_deg` `[0, 90]` (`min <= center <= max`), `pulse_min_us < pulse_center_us < pulse_max_us` (`500 / 1500 / 2500` defaults), `speed_percent` `1..100` (`80` default).[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]
- **`ServoCalibration360`:** `stop_pulse_us` `1350..1650` (`1500` default), `pulse_min_us` `400..1400`, `pulse_max_us` `1600..2600`, `max_rad_s` `(0.5, 20.0]` (`10.5` default), `spin_polarity` `+1` or `-1`.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1] Native `.pi0.json` export blocks `360°` tracks, while gated `.pi0.py` + `servo.json` export and live BLE execution require calibrated `stop_pulse_us` alignment (`center_pulse == stop_pulse_us`).[^src-20261125-development-guide-v1]

## Relationships

- [3D Robot Builder & MjSpec Compiler](../concepts/robot-builder-and-mjspec.md)
- [Physics Run & Servo Calibration Analysis](../analyses/physics-run-servo-calibration.md)
- [Pi0 Hardware Export & BLE Bridge](../concepts/pi0-hardware-and-ble-bridge.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
