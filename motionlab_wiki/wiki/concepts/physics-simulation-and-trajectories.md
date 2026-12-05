---
type: Concept
title: Physics Simulation & Trajectory Scheduling
description: Headless MuJoCo Pose Preview vs. Physics Run, configurable timestep_s,
  100 Hz TrajectoryScheduler (600 deg/s S/M/F + 360 velocity), mjSTATE_INTEGRATION
  checkpoints, and pass criteria.
tags:
- simulation
- physics
- trajectory
- mujoco
- checkpoints
- telemetry
- 600deg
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
  target_hash: sha256:72864535172c1ee0d7428ab30149b3ac736d6b8169ce19c4a964a48878598655
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Pose Preview vs. Physics Run, 600 deg/s S/M/F timing, VERIFIED_PI0_EASINGS, mjSTATE_INTEGRATION,
    RunSupervisor caps, and 20.9x RTF match DevelopmentGuide.md.
---

# Physics Simulation & Trajectory Scheduling

## Pose Preview (`mj_forward`) vs. Physics Run (`mj_step`)

`HeadlessMuJoCoRunner` (`src/ninja_motion_lab/engine/runtime.py`) separates instant kinematic inspection from dynamic physics simulation:[^src-20261125-development-guide-v1]

| Aspect | Pose Preview (`preview_pose`) | Physics Run (`step_physics`) |
| :--- | :--- | :--- |
| **MuJoCo Call** | Writes positional `qpos`/`ctrl` (zeros velocity targets) and calls `mujoco.mj_forward` | Writes `data.ctrl` (`rad` for `180°`, `rad/s` for `360°`) and steps `mujoco.mj_step` then `mj_forward` |
| **Timestep & Integrator** | Static frame evaluation (`qvel` unstepped) | Configurable `spec.option.timestep` (`0.002 s` default, `(0.0001, 0.02]` allowed), `mjINT_IMPLICITFAST`, `substeps = max(1, round(control_interval_s / model.opt.timestep))` |
| **Evidence Effect** | Never sets `simulation_tested` or `simulation_passed` | Sets `simulation_tested = True` and evaluates `evaluate_simulation_pass()` bound to `(assembly_sha256, movement_sha256)` |

## Mode-Aware Telemetry, Checkpoints & Resource Caps

- **Exact `qpos`/`qvel` Offset Lookup:** Because `floating_base=True` attaches a 7-DOF `root_freejoint`, `HeadlessMuJoCoRunner` indexes joints via `model.jnt_qposadr[j_id]` and `model.jnt_dofadr[j_id]`.[^src-20261125-development-guide-v1] Positional `180°` joints report angle tracking error into `rmse_rad` and `max_error_rad`, whereas continuous `360°` joints compare `_last_targets_vel_rad_s` against `data.qvel[dof_adr]` into `vel_rmse_rad_s` without mixing units.[^src-20261125-development-guide-v1]
- **Pass Criteria (`evaluate_simulation_pass`):** `simulation_passed` becomes `True` only when `complete=True`, `fell_over=False`, `max_tilt_rad <= fall_tilt_threshold_rad`, and all telemetry values are finite; otherwise `failure_reasons` are returned and the UI renders `Sim: failed` (surfacing upright/fell-over status, saturated actuators, `RMSE`, and `Vel RMSE` in the `Result` tab).[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- **Deterministic Checkpoints (`engine/checkpoints.py`):** `CheckpointStore` captures and restores `mjSTATE_INTEGRATION` buffers (`mj_getState` / `mj_setState` + `mj_forward`), verified bit-exact in `test_mjstate_integration_checkpoint_is_bit_exact`.[^src-20261125-development-guide-v1]
- **Resource Caps (`engine/supervisor.py`):** `RunSupervisor` enforces `max_sim_time_s` (`600 s` default), `max_wall_time_s` (`300 s` default), cooperative `cancelled` flag, and `record_output_bytes()` (`100 MB` default) on both `/ws/sim` snapshots and MCP `SimulationResult` payloads.[^src-20261125-development-guide-v1]
- **Measured Performance:** `test_headless_8_servo_mujoco_rtf_benchmark` ran `2.00 s` of 8-servo `pi0_spider` (`spider_walk_forward`) physics (1,000 `mj_step` calls) in `0.0959 s` wall time (`20.9x` RTF).[^src-20261125-development-guide-v1]

## `600°/s` S/M/F Timing & `TrajectoryScheduler`

Matching `pi0servo/motion/calculator.py` and `easing.py`, `exporters/pi0_exporter.py` defines `PHYSICAL_MAX_VELOCITY_DEG_S = 600.0` and `FMS_MULTIPLIERS = {"F": 1.0, "M": 0.75, "S": 0.50}` (`velocity_deg_s = 600.0 * (speed_limit / 100.0) * FMS_MULTIPLIERS[mode]`), computing `T_pin = |target - start| / velocity_deg_s` and rounding cumulative floating-point boundaries via `int(math.floor(cumulative_s * 1000.0 + 0.5))`.[^src-20261125-development-guide-v1] `VERIFIED_PI0_EASINGS` uses `"ease_in_out_cubic"` for single-step movements and `"ease_in_cubic"` -> `"linear"` -> `"ease_out_cubic"` for multi-step sequences, avoiding the legacy `261117` `"in_cubic"`/`"out_cubic"` bug.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

`TrajectoryScheduler` (`engine/trajectory.py`) evaluates `sample_ctrl(sim_time_s)` at `100 Hz` (`10 ms`) for both `180°` positional tracks and `360°` `velocity_segments` (`norm_speed * max_rad_s * spin_polarity`).[^src-20261125-development-guide-v1] `schemas/movement.py` (`validate_movement_against_assembly`) ensures every pin exists on `assembly.servos`, matches its `mg90s_180`/`mg90s_360` mode, and obeys `cal_180` angle limits before saving, loading, simulating, or exporting.[^src-20261125-development-guide-v1]

## Related Pages

- [MG90S Servo Actuators](../entities/mg90s-servo-actuators.md)
- [Physics Run & Servo Calibration Analysis](../analyses/physics-run-servo-calibration.md)
- [Portable Bundles & Four-Tier Evidence Model](portable-bundles-and-evidence-model.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
