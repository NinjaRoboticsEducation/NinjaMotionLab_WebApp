---
name: motionlab-development
description: Plan, implement, or review Ninja Motion Lab changes across the FastAPI/MuJoCo backend, React/Three.js frontend, schemas, presets, exporters, BLE bridge, and MCP server, ending with validation and mandatory docs/wiki sync.
---

# Develop Ninja Motion Lab

Open the `NinjaMotionLab/` root containing `pyproject.toml`, `src/ninja_motion_lab/`, and `frontend/`. Read [AGENTS.md](../../../AGENTS.md) and [DevelopmentGuide.md](../../../DevelopmentGuide.md). Check existing wiki knowledge with [motionlab-wiki-query](../motionlab-wiki-query/SKILL.md) first, and verify runtime behavior directly in source and tests. Keep sibling `NinjaRobotPi0` and `NinjaRobotPi5` repositories read-only.

1. **Trace Entry Points & Schemas First:**
   - Web/UI flows enter through `src/ninja_motion_lab/server/app.py` (`WorkspaceState`, REST `/api/*`, `WS /ws/sim` via `ws_stream.py`) and `frontend/src/` (`api/client.ts`, `api/types.ts`, Zustand stores in `store/`, Three.js viewport in `components/viewport/`).
   - CLI and MCP flows enter through `src/ninja_motion_lab/cli.py` and `src/ninja_motion_lab/mcp_server/server.py` (`21` `lab.*` tools backed by `LabToolContext` in `tools.py`). Keep `stdout` strictly pure JSON-RPC 2.0 by routing logs to `sys.stderr` (`_configure_stderr_logging()`).
   - Versioned Pydantic contracts live in `src/ninja_motion_lab/schemas/` (`assembly.py`, `movement.py`, `package.py`, `profile.py`, `simulation.py`). Update `frontend/src/api/types.ts` and `client.ts` whenever REST or WebSocket payloads change.
2. **Builder, MG90S Catalog & Headless MuJoCo `MjSpec`:**
   - Preserve `BUILDER_MODULES` and MG90S physical constants in `builder/catalog.py` (`MG90S_ARMATURE=5e-5`, `MG90S_PASSIVE_DAMPING=0.001`, `MG90S_180_KP=3.5`, `MG90S_180_DAMPRATIO=0.6`, `MG90S_STALL_TORQUE_NM=0.18`, `MG90S_360_KV=0.05`).
   - Enforce acyclic part hierarchies, safe mesh paths (`validate_assembly_tree` in `builder/tree_validator.py`), and unique BCM GPIO `20–27` (blocking buzzer `GPIO 18` and display `DC 14 / RST 15 / BLK 12`).
   - In `builder/mjspec_compiler.py`, always set `compiler.degree = False` on both `compile_assembly()` and `_build_mg90s_subspec()` so angles and `ctrlrange` compile in exact radians. Use `root_z_m=None` (`_compute_min_geom_z`) for custom builds and calibrated heights for presets (`pi0_spider`: `0.049` m; `pi0_humanoid`: `0.094` m in `presets/__init__.py`).
3. **Simulation Engine, Presets & Four-Tier Evidence:**
   - Keep `preview_pose` (`mj_forward`) strictly separate from `step_physics` (`mj_step` in `engine/runtime.py`), preserve `RunSupervisor` resource limits (`engine/supervisor.py`), `TrajectoryScheduler` (`engine/trajectory.py`), and `mjSTATE_INTEGRATION` checkpoints (`engine/checkpoints.py`).
   - Stop active playback (`stop_playback_task()`) before mutating assemblies, saving movements, loading profiles, resetting (`POST /api/project/new`), or importing `.nml.zip` bundles.
   - Bind `EvidenceState` (`contract_checked`, `simulation_tested`, `simulation_passed`, `physically_validated`, `deployed`) to exact `(assembly_sha256, movement_sha256)` digests. Never award `simulation_passed` unless `evaluate_simulation_pass()` succeeds, and never infer `physically_validated` or `deployed` from simulation, mock BLE, or offline exports.
4. **Exporters & BLE Safety Boundary:**
   - Preserve `.nml.zip` archive limits (`25 MiB` compressed, `64 MiB` uncompressed, `256` entries), ZipSlip checks, atomic `os.replace`, and bidirectional SHA-256 verification in `exporters/package_io.py`.
   - In `exporters/pi0_exporter.py`, keep `360°` tracks gated behind `confirm_360_calibrated=True` (emitting `.pi0.py` + `servo.json`, omitting `.pi0.json`).
   - In `ble/` (`client.py`, `chunker.py`, `staging_store.py`, `sync_runner.py`), keep MCP physical-test and `save_action` calls strictly staged in `.nml_state/staged_ble.json` until explicit human UI approval (`user_confirmed=True` / `/api/ble/staged/{id}/approve`). Dispatch BLE `stop` before cancelling playback and broadcasting to WebSockets, and enforce `360°` `center_pulse == stop_pulse_us` plus strict `mirror_pose` pin/bound validation.
5. **Frontend Build, Validation & Mandatory Docs/Wiki Sync:**
   - Rebuild `frontend/dist/` (`npm run build`) whenever frontend assets change.
   - Run the full check matrix in [motionlab-validation](../motionlab-validation/SKILL.md).
   - **Mandatory:** Complete [motionlab-docs-sync](../motionlab-docs-sync/SKILL.md) in the same workflow whenever user behavior, architecture, schemas, endpoints, MCP tools, or setup changes.
