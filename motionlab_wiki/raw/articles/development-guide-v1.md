# Ninja Motion Lab — Technical Developer Guide

**Version:** `1.0.0` (`nml.assembly/1.0`, `nml.movement/1.0`, `nml.profile/1.0`, `nml.config/1.0`, `nml.job/1.0`, `nml.result/1.0`, `nml.package/1.0`)  
**Target Physics Engine:** `mujoco==3.10.0` (Python `>=3.11,<3.14`, installed as Python `3.12`)  
**Target Local Origin:** `http://127.0.0.1:8765` (FastAPI + `/ws/sim` WebSocket + static `frontend/dist/`)  
**Hardware Compatibility:** Unmodified stock `NinjaRobotPi0` (BCM GPIO `20–27`, BLE GATT `00000001..0004`)

This document is the authoritative engineering manual for developers maintaining, debugging, and extending **Ninja Motion Lab**. Every file path, Python/TypeScript symbol, CSS custom property, REST endpoint, WebSocket frame, and MCP (**Model Context Protocol**) tool documented here is verified directly against the implemented repository.

---

## Table of Contents

1. [Overall Technical Concept of NinjaMotionLab (including MuJoCo Integration)](#1-overall-technical-concept-of-ninjamotionlab-including-mujoco-integration)
   - [1.1 Split Local Architecture](#11-split-local-architecture)
   - [1.2 High-Level & Data-Flow Architecture Diagrams](#12-high-level--data-flow-architecture-diagrams)
   - [1.3 Deep Dive: MuJoCo 3.10.0 Integration](#13-deep-dive-mujoco-3100-integration)
   - [1.4 Four-Tier Artifact Evidence Model](#14-four-tier-artifact-evidence-model)
2. [File Structure and System Framework](#2-file-structure-and-system-framework)
   - [2.1 Annotated Repository Directory Tree](#21-annotated-repository-directory-tree)
   - [2.2 Module Dependency & Request-Lifecycle Diagrams](#22-module-dependency--request-lifecycle-diagrams)
   - [2.3 Developer Setup, Build, Linting, Typechecking & Test Commands](#23-developer-setup-build-linting-typechecking--test-commands)
3. [Detailed Functions Explanation (including Verified Code Examples)](#3-detailed-functions-explanation-including-verified-code-examples)
   - [3.1 Schemas & Procedural MjSpec/MjVfs Builder](#31-schemas--procedural-mjspecmjvfs-builder)
   - [3.2 Simulation Engine, Trajectory Scheduler & Presets](#32-simulation-engine-trajectory-scheduler--presets)
   - [3.3 Sim-to-Real Pi0 Exporter & Portable `.nml.zip` Packager](#33-sim-to-real-pi0-exporter--portable-nmlzip-packager)
   - [3.4 Bluetooth LE Stack & Mock Rehearsal](#34-bluetooth-le-stack--mock-rehearsal)
   - [3.5 MCP `stdio` Server & FastAPI/WebSocket Transport](#35-mcp-stdio-server--fastapiwebsocket-transport)
4. [UI/UX Design System & Frontend Maintenance Guide](#4-uiux-design-system--frontend-maintenance-guide)
   - [4.1 Design Tokens & Typography](#41-design-tokens--typography)
   - [4.2 Core UI Patterns & Modern Web Platform Standards](#42-core-ui-patterns--modern-web-platform-standards)
   - [4.3 Official Icon Asset Registry](#43-official-icon-asset-registry)
   - [4.4 State Management & 3D Viewport Architecture](#44-state-management--3d-viewport-architecture)
   - [4.5 Maintenance & Extension Recipes](#45-maintenance--extension-recipes)
5. [Appendix](#5-appendix)
   - [5.1 REST API & WebSocket Endpoint Reference](#51-rest-api--websocket-endpoint-reference)
   - [5.2 Complete `lab.*` MCP Tool Reference](#52-complete-lab-mcp-tool-reference)
   - [5.3 MG90S Hardware-to-MuJoCo Parameter Mapping](#53-mg90s-hardware-to-mujoco-parameter-mapping)
   - [5.4 BLE Framing Byte-Layout Reference](#54-ble-framing-byte-layout-reference)
   - [5.5 Future `NinjaRobotPi5` 5-Gate Extensibility Specification](#55-future-ninjarobotpi5-5-gate-extensibility-specification)
   - [5.6 External Documentation & Workspace Source Links](#56-external-documentation--workspace-source-links)
6. [Project Instructions, Agent Skills & LLM Wiki Synchronization](#6-project-instructions-agent-skills--llm-wiki-synchronization)
   - [6.1 AI Coding Tool Entry Points & Agent Skills](#61-ai-coding-tool-entry-points--agent-skills)
   - [6.2 Canonical Raw Source Map (`motionlab_wiki/raw/`)](#62-canonical-raw-source-map-motionlab_wikiraw)
   - [6.3 Mandatory Documentation & Wiki Synchronization Checklist](#63-mandatory-documentation--wiki-synchronization-checklist)

---

## 1. Overall Technical Concept of NinjaMotionLab (including MuJoCo Integration)

### 1.1 Split Local Architecture

Ninja Motion Lab combines interactive CAD-like 3D robot assembly, deterministic rigid-body physics, AI coding assistant tooling, and real-time hardware deployment into a single local application that requires **no Node.js runtime** for end users:

- **Backend (Local Python Process on `127.0.0.1:8765`):** A `FastAPI` + `uvicorn` server ([server/app.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/src/ninja_motion_lab/server/app.py)) executes **MuJoCo** (**Multi-Joint dynamics with Contact**) headlessly in memory, validates kinematic trees and **BCM** (**Broadcom**) **GPIO** (**General-Purpose Input/Output**) assignments, compiles **MJCF** (**MuJoCo XML**) models procedurally, exports deterministic `NinjaRobotPi0` scripts, bridges **BLE** (**Bluetooth Low Energy**) via `bleak`, and hosts a local **MCP** (**Model Context Protocol**) `stdio` server ([mcp_server/server.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/src/ninja_motion_lab/mcp_server/server.py)).
- **Frontend (Pre-Built Static Web UI in `frontend/dist/`):** A pre-compiled **React 19 + TypeScript + Vite + Three.js** (**R3F** / `@react-three/fiber`, `@react-three/drei`, `zustand`) application is mounted directly by FastAPI on `/` (`dist/index.html`), `/assets`, and `/icons`. Rather than streaming heavy rendered images from Python, the backend streams compact JSON `SimStatusSnapshot` frames (`bodies` world poses, `joints` telemetry, `base_pos_m`, `tilt_rad`, `fell_over`) over `WS /ws/sim` at ~30 Hz, while WebGL renders locally in the browser with **DPR** (**Device Pixel Ratio**) clamped to `[1, 1.5]`.

Why headless MuJoCo + WebGL is essential on macOS and x86-64 hosts:
- Native `mujoco.viewer.launch_passive` on macOS requires launching the entire Python process through `mjpython` because Cocoa mandates OpenGL window loops on the main OS thread. Running MuJoCo strictly headless inside FastAPI eliminates `mjpython` and Cocoa thread constraints across macOS, Windows, and Linux.

---

### 1.2 High-Level & Data-Flow Architecture Diagrams

#### High-Level System Architecture

```mermaid
flowchart TB
    User["User Browser (http://127.0.0.1:8765)"]
    AI["AI Coding Tools (Claude Code / Codex / Antigravity)"]
    Pi0["Physical NinjaRobotPi0 (BLE GATT 00000001..0004)"]
    Zip["Portable Project Archive (.nml.zip)"]

    subgraph Frontend["Static Web UI (frontend/dist - React 19 + R3F + Zustand)"]
        Header["Header (Project I/O, Undo/Redo, Status Pill)"]
        Viewport["3D Viewport (Z-Up Three.js, DPR 1..1.5, TransformControls)"]
        Drawers["Collapsible Drawers (Build / Movements / Physical Test)"]
        Stores["Zustand Stores (assemblyStore, labStore, bleStore, uiStore)"]
    end

    subgraph Backend["Local Python Backend (FastAPI + uvicorn)"]
        REST["REST Endpoints (/api/*) + Loopback Host Guard"]
        WS["PoseBroadcaster (/ws/sim @ ~30 Hz, Origin Guard, 0.25s Timeout)"]
        Builder["Builder (tree_validator + mjspec_compiler)"]
        Engine["Headless MuJoCo 3.10.0 (HeadlessMuJoCoRunner + TrajectoryScheduler)"]
        Exporters["Exporters (pi0_exporter + pi0_importer + package_io)"]
        BLE["BleManager (bleak + OutboundNotifyReassembler + StagedBleStore)"]
        MCP["MCP stdio Server (lab.* tools, stderr logs only)"]
    end

    User --> Frontend
    Header --> Stores
    Viewport --> Stores
    Drawers --> Stores
    Stores <-->|"HTTP REST (JSON / multipart ZIP)"| REST
    WS -->|"SimStatusSnapshot JSON (~30 Hz)"| Stores
    REST --> Builder
    Builder -->|"CompiledRobot (MjModel + XML)"| Engine
    Engine -->|"PoseFrame -> SimStatusSnapshot"| WS
    REST --> Exporters
    Exporters <-->|"Atomic Write / Bidirectional SHA-256"| Zip
    REST <--> BLE
    BLE <-->|"500B/160B IEEE CRC32 Frames"| Pi0
    AI <-->|"JSON-RPC 2.0 over stdio"| MCP
    MCP --> Builder
    MCP --> Engine
    MCP --> Exporters
    MCP -->|".nml_state/staged_ble.json -> Human UI Approval"| BLE
```

#### End-to-End Physics & Sim-to-Real Data Flow

```mermaid
flowchart LR
    ASM["RobotAssembly (nml.assembly/1.0)"] --> VAL["validate_assembly_tree (Acyclic + GPIO 20-27)"]
    VAL --> SPEC["compile_assembly (MjSpec + MjVfs + timestep_s)"]
    SPEC --> MODEL["CompiledRobot (MjModel + gpio_to_joint + part_to_body)"]
    MOV["MovementDocument (nml.movement/1.0)"] --> MVAL["validate_movement_against_assembly"]
    MVAL --> SCHED["TrajectoryScheduler (100 Hz S/M/F + 360° Velocity)"]
    MODEL --> RUNNER["HeadlessMuJoCoRunner"]
    SCHED -->|"sample_ctrl(t)"| RUNNER
    RUNNER -->|"Pose Preview"| FWD["mj_forward (Zero Time Advance)"]
    RUNNER -->|"Physics Run (model.opt.timestep)"| STEP["mj_step (substeps from control_interval_s, implicitfast)"]
    STEP --> PASS["evaluate_simulation_pass + SHA-256 Evidence Binding"]
    PASS --> SNAP["PoseFrame -> SimStatusSnapshot (/ws/sim)"]
    MVAL --> EXP["export_pi0_pair / export_pi0_360_python + servo.json"]
    EXP --> PI0["Paired .pi0.json + .pi0.py (SafeExecutor)"]
```

---

### 1.3 Deep Dive: MuJoCo 3.10.0 Integration

#### 1. Why `mujoco==3.10.0` Is Pinned (`pyproject.toml`)
`pyproject.toml` pins `"mujoco==3.10.0"` with `requires-python = ">=3.11,<3.14"`, and both `install.sh` and `install.ps1` assert `mujoco.__version__ == '3.10.0'`:
- **Intel macOS (`x86_64`) Binary Wheel Cutoff:** `mujoco==3.10.0` is the final PyPI release shipping prebuilt `macosx_10_16_x86_64` wheels alongside `macosx_11_0_arm64`, `win_amd64`, and `manylinux_2_27_x86_64`. Releases `3.11.0` through `4.0.x` dropped `macosx_x86_64` wheels in favor of `arm64`-only macOS wheels, which would force Intel Mac users to compile from C++ source with Xcode and CMake.
- **Complete Feature Availability in `3.10.0`:** `mujoco==3.10.0` already includes `MjSpec`, `MjVfs`, `spec.attach(..., prefix=..., site=...)` with `copy_during_attach = True`, `mjINT_IMPLICITFAST`, `act.set_to_position(kp=..., dampratio=...)`, `act.set_to_velocity(kv=...)`, and `mjSTATE_INTEGRATION`.
- **Forward-Compatibility Guards for `3.16+` / `4.0.x`:** In `src/ninja_motion_lab/builder/mjspec_compiler.py` (`compile_assembly`), `savecompiled` and `savecanonical` (introduced in MuJoCo `3.16.0`) are guarded dynamically:
  ```python
  if hasattr(spec.compiler, "savecompiled"):
      spec.compiler.savecompiled = False
  if hasattr(spec.compiler, "savecanonical"):
      spec.compiler.savecanonical = False
  ```

#### 2. Procedural `MjSpec` + In-Memory `MjVfs` Compilation
Instead of string-templating brittle XML files, `compile_assembly(assembly, mesh_blobs=None, *, root_z_m=None, timestep_s=0.002)` builds a `mujoco.MjSpec()` object graph programmatically:
- **Explicit Radian Compilation (`compiler.degree = False`):** Both `compile_assembly()` (`spec.compiler.degree = False`) and `_build_mg90s_subspec()` (`sub.compiler.degree = False`) explicitly disable MuJoCo's default degree angle mode. Because `MjSpec` defaults to `degree = True`, omitting this on either the root spec or an attached sub-spec causes radian values (`[-pi/2, +pi/2]` for `±90°`) to be converted a second time into ~`±1.57°` on compile. Setting `compiler.degree = False` on both guarantees hinge `range` and actuator `ctrlrange` compile in exact radians (verified by `test_compiled_hinge_joint_ranges_are_in_exact_radians` and `test_physics_spider_walk_and_custom_servo_track_past_20_deg`).
- **Automatic Floor-Resting Spawn Height (`_compute_min_geom_z`):** When `root_z_m: float | None = None` (used for custom assemblies in `/api/builder/compile`, `/api/package/import`, and `LabToolContext`), `compile_assembly()` performs an initial compile at `z = 0.0`, measures the lowest world-frame non-plane geom coordinate via `_compute_min_geom_z(model)`, and re-compiles with `robot_root` placed at `round(max(0.005, -min_z + 0.0015), 5)` m so custom robots rest cleanly on the `z = 0` floor without mid-air drops or underground clipping. Presets supply explicit calibrated heights (`pi0_spider`: `0.049` m; `pi0_humanoid`: `0.094` m).
- **Configurable Physics Timestep:** `compile_assembly()` validates that `timestep_s` is finite within `(0.0001, 0.02]` and assigns `spec.option.timestep = float(timestep_s)` directly on the compiled model. Both `WorkspaceState` and `LabToolContext` then compute `substeps = max(1, int(round(control_interval_s / float(model.opt.timestep))))` from the actual compiled `model.opt.timestep`.
- **Sub-Spec Attachment (`copy_during_attach = True`):** Each MG90S servo is constructed as an independent composite `MjSpec` containing a `stator` body (`0.85 * MG90S_MASS_KG`) and a child `rotor` body (`0.15 * MG90S_MASS_KG`) connected by a hinge joint (`axis=[0.0, 0.0, float(servo.mounting_sign)]`). Setting `sub.copy_during_attach = True` ensures `spec.attach(sub, prefix=f"{node.joint_name}_", site=mount_site)` clones the sub-spec cleanly rather than moving/consuming it.
- **In-Memory Mesh Loading (`MjVfs`):** STL mesh blobs (such as bundled `NinjaV5_*.stl`, `SastukeV5_*.stl`, `SpiderV5_*.stl`, or user-uploaded `.stl` assets) are written into a `with mujoco.MjVfs() as vfs:` context (`vfs[rel_path] = blob`) and compiled via `model = spec.compile(vfs=vfs)`. No temporary mesh files touch disk, and `validate_safe_mesh_path()` rejects backslashes, drive prefixes, absolute paths, and `..` traversal.

#### 3. Pose Preview (`mj_forward`) vs. Physics Run (`mj_step`)
`HeadlessMuJoCoRunner` (`engine/runtime.py`) enforces a strict separation between geometric inspection and physical dynamics, and tracks mode-aware telemetry (`"position"` via `qpos` + `rmse_rad` for `180°` servos vs. `"velocity"` via `qvel[jnt_dofadr]` + `vel_rmse_rad_s` for `360°` continuous servos):

| Aspect | Pose Preview (`preview_pose`) | Physics Run (`step_physics`) |
| :--- | :--- | :--- |
| **MuJoCo API** | Writes positional `data.qpos[adr]` & `data.ctrl[aid]` (zeros velocity targets), then calls `mujoco.mj_forward(model, data)` | Writes `data.ctrl[aid]` (rad for `180°`, rad/s for `360°`) and executes `substeps` (derived from `control_interval_s / model.opt.timestep`) calls to `mujoco.mj_step(model, data)` followed by `mj_forward` |
| **Time & Velocity** | Does not integrate dynamics; `qvel` stays unstepped (UI playback advances `data.time` externally for scrubbing) | Configurable `spec.option.timestep` (`0.002 s` default, 500 Hz) driven at `100 Hz` control (`control_interval_s = 0.010 s`, i.e., `5` substeps/tick by default) |
| **Integrator** | N/A (kinematic + contact geometry evaluation) | `mujoco.mjtIntegrator.mjINT_IMPLICITFAST` (`implicitfast` solver) |
| **Actuator Physics** | N/A | `180°`: `set_to_position(kp=3.5, dampratio=0.6)`, `ctrlrange=[lo_rad, hi_rad]`; `360°`: `set_to_velocity(kv=0.05)`, `ctrlrange=[-max_rad_s, max_rad_s]` |
| **Joint & Torque Bounds** | Hinge limits applied for `180°` (`compiler.degree = False`, exact radians) | Reflected rotor inertia `armature=5e-5`, passive `damping=0.001`, symmetric stall torque `forcerange=[-0.18, 0.18]` N·m (`actuator_forcelimited` saturation checked within `1e-4` N·m) |
| **Evidence Grant** | Never grants `simulation_tested` or `simulation_passed` | Completing a bounded `physics_run` sets `simulation_tested = True` and evaluates `evaluate_simulation_pass(...)` for `simulation_passed`, bound to `(assembly_sha256, movement_sha256)` |

#### 4. Deterministic Checkpoints (`mjSTATE_INTEGRATION`) & Measured Performance
- **`CheckpointStore` (`engine/checkpoints.py`):** Uses `mujoco.mjtState.mjSTATE_INTEGRATION` (`mj_stateSize`, `mj_getState`, `mj_setState` + `mj_forward`) to capture and restore bit-exact integration buffers (`qpos`, `qvel`, `act`, `ctrl`, `time`, warmstart accelerations). Verified in `test_mjstate_integration_checkpoint_is_bit_exact` with `np.array_equal(f1.qpos, f2.qpos)`.
- **Measured Benchmark (`test_headless_8_servo_mujoco_rtf_benchmark`):** Running 2.00 s of simulated 8-servo `pi0_spider` (`spider_walk_forward`) physics (200 control ticks at 100 Hz = 1,000 `mj_step` calls at 500 Hz) on this host completed in `0.0959 s` wall time — **`20.9x` RTF** (**Real-Time Factor**, `sim_time / wall_time`), well above the `RTF >= 1.0` target.

---

### 1.4 Four-Tier Artifact Evidence Model

Defined in `src/ninja_motion_lab/__init__.py` (`EVIDENCE_TIERS`) and `schemas/movement.py` (`EvidenceState`), every `MovementDocument` tracks four independent verification tiers bound by SHA-256 digests (`assembly_sha256`, `movement_sha256`) to the exact robot assembly and movement revision. These tiers are **never collapsed into a single "Safe" badge**:

| Tier | Field (`EvidenceState`) | UI Badge (`EvidenceBadges`) | Exact Transition & Invalidation Rules |
| :--- | :--- | :--- | :--- |
| **1. Contract Checked** | `contract_checked` | `Contract: checked` | Set when validated against `nml.movement/1.0`, GPIO `20–27` bounds, `validate_movement_against_assembly` (assigned pins, matching `steps` vs `velocity_segments` mode, `cal_180` angle limits), and deterministic Pi0 schedule compilation. |
| **2. Simulation Tested / Passed** | `simulation_tested`, `simulation_passed` | `Sim: untested` / `Sim: tested` / `Sim: passed` / `Sim: failed` | Completing a bounded `physics_run` sets `simulation_tested = True` **only** if current `(assembly_sha256, movement_sha256)` still match the run's captured hashes (`_playback_loop` / `LabToolContext.run_simulation`). `simulation_passed = True` requires `evaluate_simulation_pass(...)` to succeed (`complete == True`, `fell_over == False`, `max_tilt_rad <= fall_tilt_threshold_rad`, and all metrics finite). Completed runs that tip over or fail checks render `Sim: failed` and block `Review Passing Run`. |
| **3. Physically Validated** | `physically_validated` | `Physical: validated` / `Physical: unvalidated` | Set **only** via explicit physical hardware trial sign-off (`POST /api/movements/{movement_id}/physical-validation`), which requires `simulation_passed == True` for the current `(assembly_sha256, movement_sha256)`. Simulation runs and `Mock device` rehearsals never set this to `True`. |
| **4. Deployed** | `deployed` | `Deployed: yes` / `Deployed: no` | Set **only** when `/api/ble/run` completes in live `state.ble.mode == "ble"` or `/api/ble/save-action` receives a confirmed device `action_save_status` acknowledgement (`res["acknowledged"] is True`) in `mode == "ble"`. Never set by offline file export (`.pi0.json`/`.pi0.py`) or `mock` mode. |

Editing an assembly or saving a new movement revision recomputes `assembly_sha256` and `movement_sha256` and resets `simulation_tested`, `simulation_passed`, `physically_validated`, and `deployed` to `False`.

---

## 2. File Structure and System Framework

### 2.1 Annotated Repository Directory Tree

```text
NinjaMotionLab/
├── AGENTS.md                                   # Canonical agent instructions (Codex, Antigravity, Claude Code via CLAUDE.md)
├── CLAUDE.md                                   # Claude Code entrypoint (@AGENTS.md)
├── .agents/skills/                             # 4 canonical Agent Skills (development, validation, docs-sync, wiki-query)
├── .claude/skills/                             # 4 Claude Code skill wrappers pointing to .agents/skills/
├── install.sh                                  # macOS/Linux installer: uv + Python 3.12 + mujoco==3.10.0 check
├── install.ps1                                 # Windows PowerShell installer: uv / py -3.12 + mujoco==3.10.0 check
├── run.sh                                      # macOS/Linux launcher (serve, --headless, --setup-mcp, mcp, validate, simulate, export)
├── run.ps1                                     # Windows PowerShell launcher (-Headless, -SetupMcp, mcp, serve)
├── pyproject.toml                              # Build config (hatchling), deps (mujoco==3.10.0, fastapi, bleak, mcp), ruff/mypy/pytest config
├── README.md                                   # End-user quickstart, visual tour, BLE & MCP setup manual
├── DevelopmentGuide.md                         # This technical engineering manual
├── motionlab_wiki/                             # Standalone OKF v0.2 llmwiki bundle (raw/, wiki/, .venv/bin/llmwiki)
├── .nml_state/                                 # Runtime state dir (gitignored; holds shared staged_ble.json MCP-to-UI queue)
├── DevelopmentDoc/
│   ├── NinjaMotionLab_PRD_261124.md            # Product Requirements Document (2026-11-24 baseline)
│   ├── NinjaMotionLab_Implemetation_261124.md  # Architecture, phased implementation plan & reference code
│   ├── NinjaMotionLab_Audit_261125.md          # 2026-11-25 audit report (D01–D04, U01–U04, C01–C25)
│   ├── AuditEvidence_261125/                   # Captured audit screenshots & evidence artifacts
│   ├── NinjaMotionLab_PRD_revised_261117.md    # Prior PRD baseline (superseded)
│   └── UIDesign/
│       ├── NinjaMotionLab.png                  # Studio empty-workspace mockup
│       ├── NinjaMotionLab-Build-revised.png    # Build drawer mockup
│       ├── NinjaMotionLab-Simulate.png         # Simulate & Physical Test drawer mockup
│       └── Icon/*.png                          # 15 canonical PNG icons (copied to frontend/public/icons/)
├── src/
│   └── ninja_motion_lab/
│       ├── __init__.py                         # __version__ = "1.0.0" and EVIDENCE_TIERS tuple
│       ├── cli.py                              # CLI parser & subcommands (serve, mcp, setup-mcp, validate, simulate, export)
│       ├── schemas/
│       │   ├── __init__.py
│       │   ├── assembly.py                     # PI0_SERVO_GPIO_TO_HEADER, PrimitiveNode, ServoCalibration180/360, ServoModuleNode, RobotAssembly
│       │   ├── movement.py                     # EvidenceState (SHA-256 bound), validate_movement_against_assembly, MovementStep, VelocitySegment, MovementDocument
│       │   ├── profile.py                      # JointDescriptor, BuiltinMovementSummary, ProfileSummary, RobotProfile (nml.profile/1.0)
│       │   ├── simulation.py                   # SimulationConfig, JointTelemetry (position|velocity), BodyPose, SimStatusSnapshot, SimulationJob, SimulationResult
│       │   └── package.py                      # PackageManifest (nml.package/1.0)
│       ├── builder/
│       │   ├── __init__.py
│       │   ├── catalog.py                      # MG90S physical/MuJoCo constants & BUILDER_MODULES catalog (Box, Sphere, Capsule, Cylinder, 180°, 360°)
│       │   ├── tree_validator.py               # validate_safe_mesh_path, validate_assembly_tree (DFS cycle check + GPIO check)
│       │   └── mjspec_compiler.py              # CompiledRobot, _build_mg90s_subspec, _compute_min_geom_z, _topological_nodes, compile_assembly (degree=False + MjVfs)
│       ├── engine/
│       │   ├── __init__.py
│       │   ├── runtime.py                      # PoseFrame, evaluate_simulation_pass, HeadlessMuJoCoRunner (preview_pose, step_physics, mode-aware telemetry)
│       │   ├── checkpoints.py                  # SimulationCheckpoint, CheckpointStore (mjSTATE_INTEGRATION capture/restore)
│       │   ├── trajectory.py                   # TrajectoryScheduler (100 Hz S/M/F + easing + 360° velocity tracks)
│       │   └── supervisor.py                   # ResourceLimitError, RunSupervisor (600s sim / 300s wall / 100 MB output cap + cancel flag)
│       ├── presets/
│       │   ├── __init__.py                     # PresetBundle, build_pi0_spider_assembly, build_pi0_humanoid_assembly, load_preset_bundle
│       │   ├── pi0_humanoid/
│       │   │   ├── humanoid_defaults.json      # 37 Pi0 Humanoid sequences (1,278 steps)
│       │   │   └── assets/*.stl                # 9 STL meshes (NinjaV5_*, SastukeV5_*)
│       │   └── pi0_spider/
│       │       ├── spider_defaults.json        # 20 Pi0 Spider sequences (566 steps)
│       │       └── assets/*.stl                # 8 STL meshes (NinjaV5_*, SpiderV5_*)
│       ├── exporters/
│       │   ├── __init__.py
│       │   ├── pi0_importer.py                 # import_pi0_defaults_dict, import_pi0_defaults_file
│       │   ├── pi0_exporter.py                 # PHYSICAL_MAX_VELOCITY_DEG_S (600.0), compile_pi0_schedule, export_pi0_pair, build_pi0_360_calibration_json, export_pi0_360_python
│       │   └── package_io.py                   # 25MB/64MB/256-entry caps, bidirectional SHA-256 verification, write_nml_bundle (os.replace), read_nml_bundle
│       ├── ble/
│       │   ├── __init__.py
│       │   ├── chunker.py                      # GATT UUIDs, encode_ble_command (500B), encode_outbound_notify (160B), OutboundNotifyReassembler
│       │   ├── client.py                       # BleDeviceEntry, BleManager (mock-pi0, bleak GATT + disconnected_callback -> unknown_link_lost, ACK waiters)
│       │   ├── staging_store.py                # StagedBleStore (atomic .nml_state/staged_ble.json queue bridging MCP and UI)
│       │   └── sync_runner.py                  # check_pi0_gpio_compatibility, verify_pi0_360_calibration_compatibility, run_lockstep_simulation, teach_ninja_agent_action, send_agent_chat, send_live_pose_mirror
│       ├── mcp_server/
│       │   ├── __init__.py
│       │   ├── server.py                       # _configure_stderr_logging, create_mcp_server (21 lab.* tools), run_stdio_server
│       │   ├── tools.py                        # LabToolContext (builder, bounded/cancellable simulation, export, StagedBleStore)
│       │   └── config_gen.py                   # generate_mcp_configs (.mcp.json, .codex/config.toml, .agents/mcp_config.json)
│       └── server/
│           ├── __init__.py
│           ├── app.py                          # WorkspaceState, create_app (loopback Host/Origin guards, FastAPI REST + /ws/sim + static frontend/dist/)
│           └── ws_stream.py                    # PoseBroadcaster (~30 Hz broadcast, 0.25s per-client send timeout & slow-client eviction)
├── frontend/
│   ├── index.html                              # Dark color-scheme shell with AppIcon.png
│   ├── package.json                            # React 19.1, Three 0.180, R3F 9.3, Drei 10.7, Zustand 5.0.8, Vite 7.1, Vitest 3.2
│   ├── tsconfig.json                           # Strict TypeScript (noEmit: true, ES2022)
│   ├── vite.config.ts                          # Dev proxy (/api, /ws -> 127.0.0.1:8765), manualChunks (three, r3f), Vitest jsdom config
│   ├── eslint.config.js                        # Flat ESLint config (react-hooks + react-refresh + typescript-eslint)
│   ├── public/icons/*.png                      # 15 studio PNG icons copied to dist/icons/
│   ├── dist/                                   # Pre-built production bundle served by FastAPI
│   └── src/
│       ├── main.tsx                            # React root mount + CSS imports
│       ├── App.tsx                             # Root layout, collapsible drawers, modal router, global hooks
│       ├── api/
│       │   ├── types.ts                        # TypeScript interfaces mirroring backend Pydantic schemas
│       │   └── client.ts                       # Typed fetch wrapper (ApiError, api.*, scanDevices, downloadFile)
│       ├── store/
│       │   ├── assemblyStore.ts                # Undo/Redo command stack (HISTORY_LIMIT = 100), snapTo, detach, addServo
│       │   ├── labStore.ts                     # Active profile, presetAssembly, movement, simMode, SimStatusSnapshot
│       │   ├── bleStore.ts                     # Device list, BleStatus, mirror, log, chat, isExecuting helper
│       │   └── uiStore.ts                      # Drawer state, gizmo tool, ModalState union, ortho toggle, toasts
│       ├── hooks/
│       │   ├── useSimSocket.ts                 # Bootstrap (/api/health, /api/presets, /api/ble/status) + WS /ws/sim exponential backoff
│       │   └── useShortcuts.ts                 # Q/W/E/R/S/D/Delete/Cmd+Z/Space/Esc/Ctrl+. global shortcuts
│       ├── lib/
│       │   ├── assembly.ts                     # PI0_SERVO_GPIOS, DEFAULT_CAL_180/360, halfExtents, siteOffset, subtreeIds
│       │   ├── calibration.ts                  # calibrationFieldErrors & calibrationError client-side validation
│       │   └── units.ts                        # mm/m, g/kg, deg/rad, eulerDegToQuat, quatToEulerDeg, hex/rgba conversions
│       ├── styles/
│       │   ├── design-system.css               # :root --nml-* tokens (WCAG 2.2 AA >= 4.6:1), buttons, tiles, inputs, tables, <progress>, <dialog>, toasts
│       │   └── layout.css                      # .app grid, responsive .header, .workspace, .viewcube, .drawer, .edge-tab, .inspector, .gpio-grid, .staged-card
│       ├── components/
│       │   ├── layout/ (Header.tsx, Toasts.tsx)
│       │   ├── viewport/ (Viewport.tsx, RobotScene.tsx)
│       │   ├── build/ (BuildPanel.tsx, Inspector.tsx, PrimitiveModal.tsx, ServoModal.tsx, SnapModal.tsx)
│       │   ├── movements/ (MovementsPanel.tsx, OpenMovementModal.tsx, KeyframeModal.tsx, ExportPi0Modal.tsx)
│       │   ├── simulate/ (RightPanel.tsx, BleModals.tsx)
│       │   └── ui/ (Modal.tsx, icons.tsx, primitives.tsx)
│       └── test/ (setup.ts, app.test.tsx)     # 15 Vitest unit/component/accessibility tests
└── tests/
    ├── unit/
    │   ├── test_schemas_and_gpio.py            # GPIO 20-27 allowlist, duplicate pin rejection, calibration bounds, EvidenceState
    │   ├── test_mjspec_compiler.py             # Mixed 180/360 compilation, radian jnt_range, auto floor-resting root_z_m, MjVfs STL, cycle/ZipSlip checks
    │   ├── test_pi0_timing_easing.py           # 600 deg/s timing, VERIFIED_PI0_EASINGS, move_pins export, 360° gating
    │   └── test_checkpoints_and_package.py     # mjSTATE_INTEGRATION bit-exact restore, .nml.zip SHA-256 & ZipSlip checks
    ├── integration/
    │   ├── test_pi0_presets_and_api.py         # 37 humanoid / 20 spider counts, full REST + /ws/sim + .nml.zip round-trip
    │   ├── test_fullstack_e2e.py               # Static dist/ + 15 icons, client.ts route parity, BLE mock lifecycle, 20.9x RTF benchmark
    │   └── test_audit_261125_regressions.py    # Audit D01–D04, U01–U04, C01–C25 & physics-tracking regressions (spider_walk_forward + custom 45° servo)
    ├── mcp/
    │   └── test_mcp_stdio_and_config.py        # --setup-mcp 3-client configs, LabToolContext E2E, stdout JSON-RPC isolation
    └── ble_mock/
        └── test_chunker_and_mock_rehearsal.py  # 500B/160B CRC32 chunking/corruption, GPIO collision checks, mock-pi0 API lifecycle
```

---

### 2.2 Module Dependency & Request-Lifecycle Diagrams

#### 1. Builder Compile Pipeline (`POST /api/builder/compile`)

```mermaid
sequenceDiagram
    autonumber
    participant UI as "BuildPanel.tsx"
    participant API as "FastAPI (server/app.py)"
    participant VAL as "tree_validator.py"
    participant COMP as "mjspec_compiler.py"
    participant RUN as "HeadlessMuJoCoRunner"
    participant WS as "PoseBroadcaster (/ws/sim)"

    UI->>API: "POST /api/builder/validate (RobotAssembly)"
    API->>VAL: "validate_assembly_tree(assembly)"
    VAL-->>UI: "ValidationReport (valid, errors, warnings, assigned_gpios)"
    UI->>API: "POST /api/builder/compile (RobotAssembly)"
    API->>VAL: "validate_assembly_tree(assembly)"
    API->>API: "stop_playback_task() & store custom_assembly"
    API->>COMP: "compile_assembly(assembly, root_z_m=None)"
    COMP->>COMP: "Build MjSpec (degree=False) + MG90S sub-specs + _compute_min_geom_z floor placement"
    COMP-->>API: "CompiledRobot (model, xml, gpio_to_joint, part_to_body)"
    API->>RUN: "HeadlessMuJoCoRunner(model, ...) + mj_forward"
    API->>WS: "broadcast(current_snapshot())"
    API-->>UI: "CompileResponse (profile, xml, nbody, njnt, nu, status)"
```

#### 2. Simulation WebSocket Streaming Loop (`POST /api/sim/control` & `/ws/sim`)

```mermaid
flowchart TD
    Play["POST /api/sim/control (action: play, mode)"] --> StopPrev["stop_playback_task()"]
    StopPrev --> CheckReset{"state in completed/cancelled/error?"}
    CheckReset -->|"Yes"| Reset["runner.reset() + preview_pose(initial_targets_rad)"]
    CheckReset -->|"No"| StartLoop
    Reset --> StartLoop["Create asyncio task: _playback_loop(mode)"]
    StartLoop --> Mode{"mode == physics_run?"}
    Mode -->|"Yes"| Limit["supervisor.check_limits(sim_t)"]
    Limit --> Sample["ctrl = scheduler.sample_ctrl(sim_t)"]
    Sample --> Step["substeps = round(ctrl_dt / model.opt.timestep); step_physics(ctrl, substeps)"]
    Mode -->|"No (pose_preview)"| Adv["preview_t += ctrl_dt; targets = scheduler.sample_ctrl(preview_t)"]
    Adv --> Fwd["frame = runner.preview_pose(targets)"]
    Step --> Rate{"now - last_broadcast >= 1/30 s or cur_t >= duration_s?"}
    Fwd --> Rate
    Rate -->|"Yes"| Bcast["supervisor.record_output_bytes() + broadcaster.broadcast(snap) (0.25s timeout)"]
    Rate -->|"No"| DoneCheck
    Bcast --> DoneCheck{"cur_t >= duration_s?"}
    DoneCheck -->|"Yes"| Finish["state='completed'; evaluate_simulation_pass + verify SHA-256 hashes -> simulation_tested & simulation_passed"]
    DoneCheck -->|"No"| Sleep["await asyncio.sleep(ctrl_dt) (10 ms)"]
    Sleep --> Mode
```

#### 3. Sim-to-Real Export Pipeline (`POST /api/export/pi0` & `/api/package/export`)

```mermaid
flowchart TD
    Req["ExportPi0Request (profile_id, movement_id, confirm_360_calibrated)"] --> Val["validate_movement_against_assembly(mov, asm)"]
    Val --> Check360{"Has mg90s_360 or velocity_segments?"}
    Check360 -->|"180° Positional Only"| Sched["compile_pi0_schedule (600 deg/s, S/M/F)"]
    Sched --> Pair["export_pi0_pair()"]
    Pair --> OutJson["<movement_id>.pi0.json (movements + movement_robot_types)"]
    Pair --> OutPy["<movement_id>.pi0.py (check_stop + move_pins + verified easing)"]
    Check360 -->|"360° With velocity_segments"| Gate{"confirm_360_calibrated == True?"}
    Gate -->|"False"| Err422["HTTP 422 unsupported_control_mode"]
    Gate -->|"True"| Py360["export_pi0_360_python(calibrations_360) + build_pi0_360_calibration_json() (servo.json)"]
    Check360 -->|"360° Without velocity_segments"| Err422
```

#### 4. BLE Lockstep & Mock Rehearsal State Machine (`ble/client.py`)

```mermaid
stateDiagram-v2
    [*] --> Idle: "disconnected (execution_status='idle')"
    Idle --> MockReady: "connect('mock-pi0') -> mode='mock', execution_status='ready'"
    Idle --> BleConnecting: "connect(ble_uuid, disconnected_callback) -> bleak start_notify(0003, 0004)"
    BleConnecting --> BleReady: "robot_info received & evaluate_pins()"
    BleConnecting --> Error: "Connection failed"
    MockReady --> Running: "run_lockstep(user_confirmed=True) -> Mock RX started"
    BleReady --> Running: "pre-register waiter -> execute + started + 360 cal check"
    Running --> Stopped: "stop() -> {'type':'stop'}, execution_status='stopped'"
    Running --> LinkLost: "BleakClient disconnected_callback -> unknown_link_lost"
    Running --> BleReady: "execution_status: success (save_action waits for action_save_status ACK)"
    MockReady --> Idle: "disconnect()"
    BleReady --> Idle: "disconnect()"
    LinkLost --> Idle: "manual power-off & reconnect()"
```

#### 5. MCP `stdio` JSON-RPC Bridge (`cli.py mcp`)

```mermaid
sequenceDiagram
    participant Client as "AI Client (Claude Code / Codex / Antigravity)"
    participant Stdio as "MCPServer (stdio transport)"
    participant Ctx as "LabToolContext (mcp_server/tools.py)"
    participant Engine as "MjSpec + HeadlessMuJoCoRunner"
    participant Store as "StagedBleStore (.nml_state/staged_ble.json)"

    Note over Stdio: "_configure_stderr_logging() -> sys.stderr (stdout strictly JSON-RPC)"
    Client->>Stdio: "initialize (JSON-RPC 2.0 over stdin)"
    Stdio-->>Client: "initialize result + 21 lab.* tool schemas (stdout)"
    Client->>Stdio: "tools/call lab.run_simulation(profile_id, movement_id)"
    Stdio->>Ctx: "run_simulation(...)"
    Ctx->>Engine: "compile_assembly(timestep_s) -> step_physics -> evaluate_simulation_pass"
    Ctx-->>Stdio: "{ok, job_id, result_id, sim_time_s, real_time_factor, fell_over, simulation_passed, rmse_rad, vel_rmse_rad_s}"
    Stdio-->>Client: "JSON-RPC response (stdout)"
    Client->>Stdio: "tools/call lab.prepare_physical_test(profile_id, movement_id)"
    Ctx->>Store: "add_item(kind='physical_test', status='awaiting_human_confirmation')"
    Ctx-->>Client: "{status: 'awaiting_human_confirmation', requires_human_confirmation: true}"
```

---

### 2.3 Developer Setup, Build, Linting, Typechecking & Test Commands

#### One-Script Installation & Launchers
Run from `NinjaMotionLab/`:

```bash
# macOS (Intel x86_64 & Apple Silicon arm64) and Linux (x86_64)
./install.sh          # Installs uv (if missing), Python 3.12 .venv, deps + mujoco==3.10.0 check
./run.sh              # Starts FastAPI on http://127.0.0.1:8765 and opens browser
./run.sh --headless   # Starts FastAPI without opening browser
./run.sh --setup-mcp  # Generates .mcp.json, .codex/config.toml, .agents/mcp_config.json
./run.sh mcp          # Starts stdio MCP server
```

Windows PowerShell equivalents:
```powershell
.\install.ps1
.\run.ps1
.\run.ps1 -Headless
.\run.ps1 -SetupMcp
.\run.ps1 mcp
```

#### Backend Quality & Test Commands (Verified Passing)
Run from `NinjaMotionLab/` using `.venv`:

```bash
.venv/bin/ruff check src tests            # Lint Python sources and tests (E, F, I, UP, B, SIM)
.venv/bin/ruff format --check src tests   # Verify code formatting (line-length = 100)
.venv/bin/mypy --strict src               # Strict typechecking across all source files in src/
.venv/bin/pytest -q                       # Run all 42 unit, integration, MCP, and BLE mock tests
.venv/bin/pytest -s tests/integration/test_fullstack_e2e.py -k rtf_benchmark  # Print RTF benchmark
```

#### Frontend Quality, Test & Production Build Commands (Verified Passing)
Run from `NinjaMotionLab/frontend/`:

```bash
npm run lint          # Run ESLint across src/ (React hooks, react-refresh, typescript-eslint)
npx tsc --noEmit      # Run strict TypeScript typechecker (also available as npm run typecheck)
npx vitest run        # Run jsdom + Testing Library unit/component suite (15 tests in app.test.tsx)
npm run build         # Typecheck (tsc --noEmit) and bundle static assets into frontend/dist/
npm run dev           # Start Vite HMR dev server on :5173 (proxies /api and /ws to 127.0.0.1:8765)
```

---

## 3. Detailed Functions Explanation (including Verified Code Examples)

### 3.1 Schemas & Procedural `MjSpec`/`MjVfs` Builder

#### BCM GPIO `20–27` Enforcement (`schemas/assembly.py`)
`NinjaRobotPi0` addresses actuators solely by BCM GPIO pin numbers on the 8-servo bank `20..27`. `assembly.py` binds the hardware header map and enforces validity at Pydantic deserialization time:
- `PI0_SERVO_GPIO_TO_HEADER` maps `{20: 38, 21: 40, 22: 15, 23: 16, 24: 18, 25: 22, 26: 37, 27: 13}`.
- `ServoModuleNode._validate_servo_modal_fields()` rejects any `gpio_pin not in ALLOWED_SERVO_GPIOS`, and defaults `cal_180 = ServoCalibration180()` for `mg90s_180` (clearing `cal_360 = None`) or `cal_360 = ServoCalibration360()` for `mg90s_360` (clearing `cal_180 = None`).
- `RobotAssembly._validate_unique_pins_and_names()` rejects duplicate `id` across primitives and servos, duplicate `gpio_pin`, and duplicate `joint_name`.

#### Assembly-Aware Movement Validation & Revision Digests (`schemas/movement.py`)
`schemas/movement.py` prevents cross-mode channel mismatches and stale evidence grants across revisions:
- `compute_assembly_sha256(assembly)` and `compute_movement_sha256(movement)` (excluding mutable `evidence`) produce canonical SHA-256 digests stored in `EvidenceState`.
- `validate_movement_against_assembly(movement, assembly)` verifies every pin in `initial_pose_deg`, `steps`, `per_servo_speeds`, and `velocity_segments` exists on `assembly.servos`, requires `mg90s_180` for positional steps and `mg90s_360` for `velocity_segments`, and checks positional angles against each servo's `cal_180` `[angle_min_deg, angle_max_deg]` bounds. Called before `/api/movements`, `/api/sim/load`, `/api/export/pi0`, `/api/package/import`, and `LabToolContext` save/validate/run/export.

#### Acyclic Tree & Safe Mesh Path Validation (`builder/tree_validator.py`)
`validate_assembly_tree(assembly: RobotAssembly) -> ValidationReport` performs:
1. `validate_safe_mesh_path(mesh_asset)`: rejects empty strings, `:` (Windows drive letters), `\`, absolute paths, and `..` path traversal.
2. Parent existence & self-parenting checks across the combined `primitives` + `servos` `parent_map`.
3. Three-color **DFS** (**Depth-First Search**) cycle detection (`0=unvisited, 1=visiting, 2=done`) reporting exact cycle chains (`"a -> b -> a"`).

#### Composite MG90S Sub-Specs, Radian Compilation & Floor Placement (`builder/mjspec_compiler.py`)
`_build_mg90s_subspec(servo: ServoModuleNode)` creates a reusable `MjSpec` with `sub.compiler.degree = False` and `sub.copy_during_attach = True`, a `stator` body (`housing` + `flange` geoms and `mount_bottom`, `mount_side_L`, `mount_side_R` sites), and a child `rotor` body (`MG90S_SHAFT_OFFSET_M = (0.0055, 0.0, 0.0155)`) carrying the `hinge` joint, `horn` geom, and `horn_mount` site.

In `compile_assembly()`:
- **Exact Radian Bounds (`compiler.degree = False`):** Both `spec.compiler.degree = False` in `compile_assembly()` and `sub.compiler.degree = False` in `_build_mg90s_subspec()` are set explicitly so hinge `range` (`[lo_rad, hi_rad]`, e.g., `[-pi/2, +pi/2]` for `±90°`) and actuator `ctrlrange` compile in exact radians rather than triggering MuJoCo's default degree-mode double conversion (verified in `test_compiled_hinge_joint_ranges_are_in_exact_radians` and `test_physics_spider_walk_and_custom_servo_track_past_20_deg`).
- **Automatic Floor-Resting Height (`_compute_min_geom_z(model)`):** When `root_z_m: float | None = None`, `compile_assembly()` compiles initially with `robot_root` at `z = 0.0`, calls `_compute_min_geom_z(model)` (running `mj_forward` at `qpos0` and inspecting every non-plane box, sphere, capsule, cylinder, or mesh bounding radius), sets `safe_root_z = round(max(0.005, -min_z + 0.0015), 5)`, and re-compiles so custom assemblies rest cleanly on the `z = 0` floor.
- **Topological Ordering & `part_to_body` Mapping:** `_topological_nodes(assembly)` orders parents before children, attaches each servo sub-spec with `prefix = f"{node.joint_name}_"`, and populates `part_to_body` (`part_to_body[node.id] = node.id` for primitives; `part_to_body[node.id] = f"{prefix}stator"` and `part_to_body[f"{node.id}_rotor"] = f"{prefix}rotor"` for servos), allowing `HeadlessMuJoCoRunner` to emit world-frame poses keyed directly by frontend part IDs.

```python
# Verified excerpt from src/ninja_motion_lab/builder/mjspec_compiler.py
sub = _build_mg90s_subspec(node)  # sets sub.compiler.degree = False
prefix = f"{node.joint_name}_"
spec.attach(sub, prefix=prefix, site=mount_site)

joint_full_name = f"{prefix}hinge"
actuator_name = f"act_gpio{node.gpio_pin}_{node.joint_name}"
gpio_to_joint[node.gpio_pin] = joint_full_name
gpio_to_actuator[node.gpio_pin] = actuator_name

rotor_body = spec.body(f"{prefix}rotor")
body_index[node.id] = rotor_body
part_to_body[node.id] = f"{prefix}stator"
part_to_body[f"{node.id}_rotor"] = f"{prefix}rotor"

if node.servo_model == "mg90s_180" and node.cal_180 is not None:
    lo_rad = math.radians(node.cal_180.angle_min_deg)
    hi_rad = math.radians(node.cal_180.angle_max_deg)
    act = spec.add_actuator(
        name=actuator_name,
        target=joint_full_name,
        trntype=mujoco.mjtTrn.mjTRN_JOINT,
    )
    act.set_to_position(kp=MG90S_180_KP, dampratio=MG90S_180_DAMPRATIO)
    act.forcerange = [-MG90S_STALL_TORQUE_NM, MG90S_STALL_TORQUE_NM]
    act.ctrlrange = [lo_rad, hi_rad]

with mujoco.MjVfs() as vfs:
    for rel_path, blob in (mesh_blobs or {}).items():
        vfs[rel_path] = blob
    model = spec.compile(vfs=vfs)
    if root_z_m is None:
        min_z = _compute_min_geom_z(model)
        safe_root_z = round(max(0.005, -min_z + 0.0015), 5)
        root_body.pos = [0.0, 0.0, safe_root_z]
        model = spec.compile(vfs=vfs)
```

---

### 3.2 Simulation Engine, Trajectory Scheduler & Presets

#### Mode-Aware Telemetry, `jnt_qposadr`/`jnt_dofadr`, and Pass Criteria (`engine/runtime.py`, `engine/supervisor.py`)
When `assembly.floating_base` is `True`, `compile_assembly` attaches a 7-DOF `<freejoint name="root_freejoint"/>` (`pos(3) + quat(4)`) to `robot_root`, shifting all servo hinge indices in `data.qpos` and `data.qvel`. `HeadlessMuJoCoRunner.__init__` resolves exact `qpos` and `qvel` offsets using `model.jnt_qposadr[j_id]` and `model.jnt_dofadr[j_id]` rather than assuming sequential indices:

```python
# Verified excerpt from src/ninja_motion_lab/engine/runtime.py
for pin, j_name in gpio_to_joint.items():
    j_id = int(mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, j_name))
    if j_id >= 0:
        self._gpio_qpos_adr[pin] = int(model.jnt_qposadr[j_id])
        self._gpio_dof_adr[pin] = int(model.jnt_dofadr[j_id])
        self._last_targets_rad[pin] = 0.0
        self._last_targets_vel_rad_s[pin] = 0.0
```

In `snapshot_frame()`:
- Positional (`control_mode == "position"`) joints compare `_last_targets_rad[pin]` against `data.qpos[adr]` and contribute to `rmse_rad` / `max_error_rad`.
- Continuous (`control_mode == "velocity"`) joints compare `_last_targets_vel_rad_s[pin]` against `data.qvel[dof_adr]` and contribute separately to `vel_rmse_rad_s`, leaving `target_rad = 0.0` so angle and velocity units are never mixed.
- All NumPy buffers (`xpos`, `xquat`, `qpos`) are deep-copied as `np.float32` before crossing async WebSocket boundaries, tilt is computed from `robot_root` `wxyz` via `acos(clamp(1 - 2*(x*x + y*y), -1, 1))`, and torque saturation is detected wherever `actuator_forcelimited[idx]` is true and `actuator_force[idx]` hits `forcerange` within `1e-4` N·m.
- `evaluate_simulation_pass(...)` sets `simulation_passed = True` only when `complete=True`, `fell_over=False`, `max_tilt_rad <= fall_tilt_threshold_rad`, and all error/tilt metrics are finite, returning explicit `failure_reasons` otherwise.
- `RunSupervisor.record_output_bytes(nbytes)` enforces `SimulationConfig.max_output_bytes` on serialized snapshots in `WorkspaceState._playback_loop` and on serialized `SimulationResult` payloads in `LabToolContext.run_simulation`.

#### Deterministic Checkpoints (`engine/checkpoints.py`)
`CheckpointStore` wraps `mjSTATE_INTEGRATION`:
- `capture(data, step_index)` allocates `np.empty(self._state_size, dtype=np.float64)` and invokes `mujoco.mj_getState(self._model, data, buf, self._SIGNATURE)`.
- `restore(data, checkpoint)` validates shape `(self._state_size,)`, calls `mujoco.mj_setState(...)`, and calls `mujoco.mj_forward(self._model, data)` to recompute derived kinematics and contact forces.

#### 100 Hz Trajectory Scheduling (`engine/trajectory.py`)
`TrajectoryScheduler.sample_ctrl(sim_time_s)` evaluates both tracks at each 10 ms control tick:
1. **Positional `mg90s_180` tracks:** Uses `compile_pi0_schedule` segments (`start_ms`, `end_ms`, `per_pin_duration_s`, `easing`). For the active segment, progress `min(1.0, seg_elapsed_s / pin_dur_s)` is passed through `eval_pi0_easing(active_seg.easing, progress)`, linearly interpolating between `start_deg` and `target_deg` and converting to radians.
2. **Continuous `mg90s_360` velocity tracks:** Iterates `movement.velocity_segments` by cumulative `duration_ms / 1000.0`, mapping `norm_speed * max_rad_s * spin_polarity` to `mg90s_360` actuators (defaulting to `0.0` rad/s outside active segments).

#### Bundled Presets (`presets/__init__.py`)
- **`pi0_humanoid`:** `build_pi0_humanoid_assembly()` (8 `mg90s_180` servos on GPIO `20–27`, `root_z_m = 0.094`) paired with `humanoid_defaults.json` (**37 sequences / 1,278 steps**).
- **`pi0_spider`:** `build_pi0_spider_assembly()` (8 `mg90s_180` servos on GPIO `20–27`, `root_z_m = 0.049`) paired with `spider_defaults.json` (**20 sequences / 566 steps**).

Both preset counts are verified in `tests/integration/test_pi0_presets_and_api.py` (`test_pi0_presets_import_exact_counts`).

---

### 3.3 Sim-to-Real Pi0 Exporter & Portable `.nml.zip` Packager

#### `600°/s` S/M/F Timing & Verified `pi0servo` Easing (`exporters/pi0_exporter.py`)
Matching `NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py` and `easing.py`:
- **Constants:** `PHYSICAL_MAX_VELOCITY_DEG_S = 600.0`, `FMS_MULTIPLIERS = {"F": 1.0, "M": 0.75, "S": 0.50}`.
- **Per-Pin Velocity & Step Duration:**
  $$\text{velocity\_deg\_s} = 600.0 \times \frac{\text{speed\_limit}}{100.0} \times \text{FMS\_MULTIPLIERS}[\text{mode}]$$
  $$T_{\text{pin}} = \frac{|\theta_{\text{target}} - \theta_{\text{start}}|}{\text{velocity\_deg\_s}}$$
  Cumulative floating-point seconds `cumulative_s` are incremented by `max_dur_s` across active pins in each step and rounded once per boundary via `int(math.floor(cumulative_s * 1000.0 + 0.5))`.
- **Verified Easing Keys (`VERIFIED_PI0_EASINGS`):** `{"linear", "ease_in", "ease_out", "ease_in_out", "ease_in_cubic", "ease_out_cubic", "ease_in_out_cubic"}`. Position-aware selection via `select_pi0_sequence_easing(step_index, total_steps)` picks `"ease_in_out_cubic"` for single-step movements, `"ease_in_cubic"` for step `0`, `"linear"` for intermediate steps, and `"ease_out_cubic"` for the final step.

```python
# Verified excerpt from src/ninja_motion_lab/exporters/pi0_exporter.py
def select_pi0_sequence_easing(step_index: int, total_steps: int) -> str:
    """Match NinjaRobotPi0 movement_controller.py:139-146 position-aware easing."""
    if total_steps <= 1:
        return "ease_in_out_cubic"
    if step_index == 0:
        return "ease_in_cubic"
    if step_index == total_steps - 1:
        return "ease_out_cubic"
    return "linear"
```

- **Positional vs. Gated `360°` Export:**
  - `export_pi0_pair(...)` generates paired `.pi0.json` (`movements` + `movement_robot_types`) and `.pi0.py` (`check_stop()` + `robot.servos.move_pins(..., speed_mode=..., easing=..., force=True)`), and raises `ValueError("unsupported_control_mode: ...")` if `has_continuous_360_channels=True`.
  - `export_pi0_360_python(..., calibrations_360=...)` requires `user_confirmed=True` (otherwise raising `PermissionError`) and verified `calibrated_360_pins`, applies each servo's `ServoCalibration360.spin_polarity` (`+1` / `-1`) and `max_rad_s` metadata, embeds calibration header comments (`stop_pulse_us`, `pulse_range`, `spin_polarity`, `max_rad_s`), emits `robot.servos.move_all_angles([cmd_i.get(p) for p in pins])`, `sleep(duration_s)`, and a `finally:` block commanding `0.0` (stop) on all active `360°` pins.
  - `build_pi0_360_calibration_json(calibrations_360)` emits a companion `servo_calibration_json` (`servo.json` mapping with `min_pulse`, `center_pulse = stop_pulse_us`, `max_pulse`, `stop_pulse_us`, `spin_polarity`, `max_rad_s`) in both `/api/export/pi0` and `lab.export_movement`.

#### Atomic `.nml.zip` Packager (`exporters/package_io.py`, `server/app.py`)
- **`write_nml_bundle(...)`:** Builds archive bytes in memory (`write_nml_bundle_bytes`) with SHA-256 checksums for every file inside `manifest.json` (`schema_version: "nml.package/1.0"`), writes to a sibling temporary file via `tempfile.mkstemp`, and atomically swaps into place with `os.replace(tmp_path, dest_path)`.
- **`read_nml_bundle_bytes(raw_zip)`:** Enforces resource bounds (`MAX_ARCHIVE_COMPRESSED_BYTES = 25 * 1024 * 1024`, `MAX_ARCHIVE_UNCOMPRESSED_BYTES = 64 * 1024 * 1024`, `MAX_ARCHIVE_ENTRIES = 256`), rejects symlinks (`(info.external_attr >> 16) & 0o170000 == 0o120000`), rejects ZipSlip paths and duplicate entries, requires both `manifest.json` and `robot.nml.json`, and enforces **bidirectional SHA-256 manifest coverage** (`declared_members == non_manifest_members`) before verifying every digest.
- **Atomic Import & Preset-Aware Export (`server/app.py`):** `POST /api/package/import` parses `manifest.json` (`PackageManifest`), `robot.nml.json`, `model.xml` (XML validation), restores `assets/*`, compiles via `compile_assembly(..., mesh_blobs=staged_assets)`, and validates all `movements/*.movement.json` against the assembly in memory before atomically replacing `custom_assembly`, `movements["custom_assembly"]`, and `custom_assets` (returning `profile` summary alongside `assembly`, `movements`, and `status`). `POST /api/package/export` accepts `profile_id` so exporting a preset (`pi0_spider` / `pi0_humanoid`) bundles its assembly, STL mesh assets (`load_preset_stl_assets`), and selected/all movements cleanly.

---

### 3.4 Bluetooth LE Stack & Mock Rehearsal

#### GATT UUIDs & 500B/160B IEEE CRC32 Framing (`ble/chunker.py`)
Matching `NinjaRobotPi0/ninja_ble/src/ninja_ble/service.py` and `chunking.py`:
- `SERVICE_UUID = "00000001-710e-4a5b-8d75-3e5b444bc3cf"`
- `CHAR_COMMAND_UUID = "00000002-710e-4a5b-8d75-3e5b444bc3cf"`
- `CHAR_RESPONSE_UUID = "00000003-710e-4a5b-8d75-3e5b444bc3cf"`
- `CHAR_STATUS_UUID = "00000004-710e-4a5b-8d75-3e5b444bc3cf"`
- Payloads `<= 500` bytes (not starting with `0x01`/`0x02`/`0x03`) are sent in a single packet; larger payloads use `PACKET_HEADER (0x01)`, `PACKET_DATA (0x02)` (`INBOUND_CHUNK_SIZE = 500`), and `PACKET_EOF (0x03)` with IEEE CRC32 (`binascii.crc32(payload) & 0xFFFFFFFF`).
- Outbound notifications from Pi0 arrive in `160`-byte chunks (`OUTBOUND_NOTIFY_CHUNK_SIZE = 160`) and are reassembled by `OutboundNotifyReassembler` with a `30.0 s` transfer timeout (`TRANSFER_TIMEOUT_S = 30.0`).

#### `robot_info` Pin Subset & Peripheral Collision Check (`ble/sync_runner.py`)
```python
# Verified excerpt from src/ninja_motion_lab/ble/sync_runner.py
def check_pi0_gpio_compatibility(
    robot_info_event: Mapping[str, object],
    required_servo_pins: set[int],
) -> PinCompatibilityReport:
    """Check required servo pins against configured gpio_pins and buzzer/display pins."""
    hw = robot_info_event.get("hardware_configuration")
    if not isinstance(hw, Mapping):
        return PinCompatibilityReport(compatible=False, missing_pins=sorted(required_servo_pins), collisions=[])
    servos = hw.get("servos")
    configured_pins = {int(p) for p in servos["gpio_pins"]} if isinstance(servos, Mapping) and isinstance(servos.get("gpio_pins"), list) else set()
    missing = sorted(required_servo_pins - configured_pins)

    reserved: set[int] = set()
    buzzer = hw.get("buzzer")
    if isinstance(buzzer, Mapping) and isinstance(buzzer.get("pin"), int):
        reserved.add(buzzer["pin"])
    display = hw.get("display")
    if isinstance(display, Mapping):
        for field_name in ("dc", "rst", "blk"):
            val = display.get(field_name)
            if isinstance(val, int):
                reserved.add(val)

    collisions = sorted(required_servo_pins & reserved)
    return PinCompatibilityReport(
        compatible=(len(missing) == 0 and len(collisions) == 0),
        missing_pins=missing,
        collisions=collisions,
    )
```

#### `BleManager` Workflows, Safety Hardening & Shared Staging (`ble/client.py`, `ble/sync_runner.py`, `ble/staging_store.py`)
- **Offline Mock Rehearsal (`MOCK_DEVICE_ID = "mock-pi0"`):** `BleManager.scan()` always prepends `Mock device · Offline rehearsal` (`is_mock=True`), allowing full testing of `connect`, GPIO preflight, `run_lockstep`, `mirror_pose`, `save_action`, `chat`, and `stop` without Bluetooth hardware. Mock mode never sets `physically_validated` or `deployed`.
- **Pre-TX Waiter Registration & Terminal-State Protection:** `run_lockstep_simulation` registers `prepare_waiter(req_id)` (`_started_events[req_id]`) **before** `send_cmd(...)` so fast `started` notifications are never missed; `BleManager.save_action` registers `_save_futures[req_id]` before `teach_ninja_agent_action` and blocks up to `ack_timeout_s = 10.0` for `action_save_status` (`ok: true` or `"ok"`/`"saved"`/`"success"`/`"created"`/`"overwritten"`); `BleManager.chat` registers `_chat_futures[req_id]` before `send_agent_chat`. In `_on_notify`, incoming `"started"`/`"running"` events cannot overwrite terminal states `("stopped", "error", "unknown_link_lost")`.
- **BLE Link-Loss Safety (`disconnected_callback` -> `unknown_link_lost`):** Real connections instantiate `BleakClient(device_id, disconnected_callback=self._on_bleak_disconnect)`. Disconnect events marshal via `loop.call_soon_threadsafe(self._handle_link_lost)`, which clears `connected`, sets `execution_status = "unknown_link_lost"` (if a run was active), fails pending `info`/`chat`/`save` futures, releases `_started_events`, and invokes `WorkspaceState._on_ble_link_lost()` to cancel active MuJoCo playback.
- **`360°` Calibration Verification & Strict `Live Pose Mirror`:** `run_lockstep` invokes `verify_pi0_360_calibration_compatibility(self.robot_info, calibrations_360)` before executing `360°` tracks, requiring Pi0 `robot_info` `center_pulse == cal.stop_pulse_us`. `BleManager.mirror_pose` rejects non-finite or out-of-range angles (`[-90, 90]`), unassigned pins, `mg90s_360` velocity channels, angles outside `cal_180` bounds, and failing `evaluate_pins()` compatibility before `send_live_pose_mirror` (`<= 500 B`).
- **Stop-Before-Broadcast Ordering (`POST /api/ble/stop`):** `api_ble_stop()` awaits `state.ble.stop()` **first**, before cancelling simulation playback and awaiting WebSocket broadcasts.
- **Shared MCP-to-UI Queue (`StagedBleStore`):** `.nml_state/staged_ble.json` (overrideable via `NML_STATE_DIR`, capped at `MAX_STAGED_ITEMS = 50`, written atomically via `tempfile.mkstemp` + `os.replace`) bridges `LabToolContext` and `WorkspaceState` for human `Approve` / `Reject` confirmation in `RightPanel.tsx`.
- **BLE `chat` & Stock Pi0 Behavior (`STOCK_PI0_CHAT_NOTE`):** Stock `NinjaRobotPi0` (`ninja_core/dispatcher.py`) answers BLE `chat` queries with text only and does not invoke `execute_action_plan` (unlike its HTTP `/api/agent/chat`). `BleManager.chat()` surfaces `STOCK_PI0_CHAT_NOTE` to the UI. For Pi0 firmware maintainers wishing to enable execution from BLE chat in a separate `NinjaRobotPi0` PR, an optional additive patch in `NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py` (after line 235) is:
  ```python
  # Optional future enhancement for NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py:
  if cmd_data.get("execute_plan") and result.get("action_plan") and self.runtime_pipeline:
      await self.execute_action_chain(result["action_plan"].get("action_chain", []))
  ```

---

### 3.5 MCP `stdio` Server & FastAPI/WebSocket Transport

#### Strict `stdout` Hygiene & Bounded/Cancellable `LabToolContext` (`mcp_server/server.py`, `mcp_server/tools.py`)
Because MCP `stdio` uses newline-delimited JSON-RPC 2.0 on `stdout`, any stray log line on `stdout` corrupts the client transport. `create_mcp_server()` calls `_configure_stderr_logging()` (`logging.basicConfig(stream=sys.stderr, level=logging.WARNING, force=True)`) before instantiating `MCPServer("ninja-motion-lab")` and registering all 21 `lab.*` tools backed by `LabToolContext`.
- **Draft 2020-12 Typed Schemas:** Each wrapper function carries explicit PEP 484 type annotations so `MCPServer.add_tool(fn, name=tool_name)` derives strict JSON schemas.
- **Configurable Timestep, Resource Caps & Cooperative Cancellation:** `LabToolContext.run_simulation()` passes `self.sim_config.timestep_s` into `compile_assembly()`, computes `substeps_per_ctrl` from `compiled.model.opt.timestep`, validates target-only `steps` duration against `max_sim_time_s`, steps in bounded chunks checking `supervisor.cancelled` and `supervisor.check_limits()`, enforces `supervisor.record_output_bytes()` on serialized `SimulationResult`, and evaluates `evaluate_simulation_pass()`. `cancel_job(job_id)` signals the active `RunSupervisor` in `_active_supervisors` and preserves terminal job states (`"completed"`, `"failed"`, `"cancelled"`).
- **Shared Human-Confirmed BLE Staging:** `lab.prepare_physical_test` and `lab.stage_save_action` persist records to `StagedBleStore` (`.nml_state/staged_ble.json`) with `status: "awaiting_human_confirmation"` and `requires_human_confirmation: True`.
- **Multi-Client Config Generator (`mcp_server/config_gen.py`):** `generate_mcp_configs(project_root)` writes `.mcp.json` (Claude Code), `.codex/config.toml` (OpenAI Codex, with `startup_timeout_sec = 10` and `tool_timeout_sec = 120`), and `.agents/mcp_config.json` (Google Antigravity).

#### Security-Hardened FastAPI REST & `/ws/sim` Broadcaster (`server/app.py`, `server/ws_stream.py`)
- **`WorkspaceState`** holds active `RobotAssembly` definitions (`pi0_spider`, `pi0_humanoid`, and `custom_assembly`), `custom_assets`, `HeadlessMuJoCoRunner`, `TrajectoryScheduler`, `BleManager`, `StagedBleStore`, and `PoseBroadcaster`. Saving onto the active profile via `POST /api/movements` stops playback, reloads `state.scheduler`, resets the runner to initial pose, and broadcasts a fresh snapshot.
- **Loopback `Host` & `Origin` Guards:** `loopback_host_guard` HTTP middleware invokes `_is_allowed_host(host_header)` allowing only `127.0.0.1`, `localhost`, `::1`, and `[::1]` (returning HTTP `403` otherwise). `ws_sim_endpoint` validates both `_is_allowed_host` and `_is_allowed_origin` **before** calling `accept()`, closing rejected sockets with WebSocket code `1008`.
- **Bounded WebSocket Broadcast (`PoseBroadcaster` in `ws_stream.py`):** Broadcasts concurrently via `asyncio.gather` with `WS_SEND_TIMEOUT_S = 0.25` per client; slow or failed clients are immediately evicted from `_clients` and closed (`code=1001`) so they never stall simulation or control paths.
- In `create_app()`, `app` enables CORS for `127.0.0.1:8765`, `localhost:8765`, `127.0.0.1:5173`, and `localhost:5173`, and mounts `frontend/dist/assets` (`/assets`), `frontend/dist/icons` (`/icons`), and the SPA fallback (`serve_spa`).

---

## 4. UI/UX Design System & Frontend Maintenance Guide

### 4.1 Design Tokens & Typography

All colors, typography, radii, and elevation live in `:root` (`color-scheme: dark`) inside `frontend/src/styles/design-system.css`. **Never hardcode hex colors in component CSS or TSX** (except Three.js scene props where CSS variables are not directly consumed, which match the same palette).

| CSS Token | Value | Role / Surface |
| :--- | :--- | :--- |
| `--nml-header` | `#141517` | Persistent `40px` (`--nml-header-h`) top application bar |
| `--nml-canvas` | `#424345` | Full-bleed Three.js 3D viewport studio charcoal background |
| `--nml-grid-minor` / `--nml-grid-major` | `#4c4d50` / `#5a5b5e` | XY studio floor subdivision lines |
| `--nml-axis-x` / `--nml-axis-y` / `--nml-axis-z` | `#c8364a` / `#5c9e1c` / `#3c5bd6` | Z-up Red X-axis, Green Y-axis, Blue Z-axis |
| `--nml-drawer` | `#0c121e` | Left (`Build` / `Movements`) & Right (`Physical Test`) collapsible drawers (`--nml-drawer-w: 327px`) |
| `--nml-tab-active` / `--nml-tab-inactive` | `#0d1524` / `#525866` | Vertical rotated edge tabs (`--nml-tab-w: 33px`; WCAG 2.2 AA `>= 4.6:1` vs `#fff`) |
| `--nml-sunken` | `#080c14` | Sunken tables (`Part \| Snap To`, `Joint \| Target \| Observed`) & log consoles |
| `--nml-modal-body` | `#0b111d` | Native `<dialog>` modal body & toast background |
| `--nml-tile` / `--nml-tile-hover` | `#5b6170` / `#6c7383` | `69×69px` Add Part / Edit Part icon tiles |
| `--nml-blue` / `--nml-blue-hover` / `--nml-blue-press` | `#1f68b5` / `#2370c2` / `#185291` | Primary CTAs, modal headers, active folder/segmented tabs, `<progress>` fill, scrollbar thumb (WCAG 2.2 AA `>= 4.6:1` vs `#fff` / `#f3f5f8`) |
| `--nml-gray-btn` / `--nml-gray-btn-hover` | `#525866` / `#5e6575` | Secondary actions (`Scan BLE`, `Edit Keyframes`, `Export Pi0`, WCAG 2.2 AA `>= 4.6:1`) |
| `--nml-danger` / `--nml-danger-hover` | `#b82e27` / `#c9352d` | Emergency `Stop` button & error borders (WCAG 2.2 AA `>= 4.6:1`) |
| `--nml-success` / `--nml-warning` | `#3fb468` / `#e3a33a` | BLE connected / compatible pin badges, `Estimated model` & torque saturation warnings |
| `--nml-input` / `--nml-input-dark` / `--nml-progress-track` | `#c4c8ce` / `#0c121e` / `#cfd4dc` | Light modal inputs (`--nml-text-on-input: #0b111d`), dark drawer inputs, `<progress>` track |
| `--nml-text` / `--nml-text-muted` / `--nml-text-faint` | `#f3f5f8` / `#a9b0bb` / `#7b8089` | Primary text, secondary metadata, and `Offline` pill state |
| `--nml-focus` / `--nml-focus-ring` | `#8cc4ff` | **WCAG 2.2 AA** `2px solid var(--nml-focus)` `:focus-visible` keyboard focus ring |

**Typography & Spacing Scales:**
- `--nml-font-ui`: `'Roboto', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif`
- `--nml-font-action`: `'DM Sans', 'Avenir Next', 'Segoe UI', system-ui, sans-serif` (used on `.nml-btn` at `font-weight: 700`)
- `--nml-font-data`: `'Roboto Mono', 'SF Mono', ui-monospace, 'Cascadia Mono', monospace`
- Numeric inputs, joint tables, and Base/Rotation diagnostics apply `font-variant-numeric: tabular-nums`.
- Type scale: `--nml-fs-xs: 0.75rem`, `--nml-fs-sm: 0.8125rem`, `--nml-fs-md: 0.9375rem`, `--nml-fs-lg: 1rem`, `--nml-fs-xl: 1.25rem`.
- Spacing & radii: `--nml-space-1..5` (`4px, 8px, 12px, 16px, 24px`), `--nml-radius-sm/md/lg` (`4px, 7px, 10px`), `--nml-dur: 200ms` (automatically set to `0ms` under `@media (prefers-reduced-motion: reduce)`).

---

### 4.2 Core UI Patterns & Modern Web Platform Standards

1. **Collapsible Drawers, Responsive Header & Single-Drawer Auto-Collapse (`layout.css`, `uiStore.ts`, `primitives.tsx`):**
   - `.drawer--left` (`data-open={leftOpen}`) houses `BuildPanel` and `MovementsPanel`, toggled by `.edge-tab` buttons with `writing-mode: vertical-rl` and `aria-expanded` / `aria-controls`.
   - `.drawer--right` (`data-open={rightOpen}`) houses `RightPanel` (`Simulate` + `Physical Test`) with the `Physical Test` edge tab.
   - **Responsive Breakpoints (`layout.css` & `uiStore.ts`):** Header uses `min-width: 0` and ellipsis truncation alongside `@media (max-width: 1080px)` (`--nml-drawer-w: 280px`, hides secondary `.header__profile` and `.header__tools .label`), `@media (max-width: 820px)` (compact project input/pill), and `@media (max-width: 680px)` (`--nml-drawer-w: calc(100vw - var(--nml-tab-w) - 8px)`, scales ViewCube `0.75`). In `useUiStore`, whenever `window.innerWidth < NARROW_VIEWPORT_PX` (`980px`), opening a left or right drawer automatically collapses the opposite drawer so the 3D viewport stays visible.
2. **Mode-Aware Diagnostics, 360° Keyframes & Inline Validation (`MovementsPanel.tsx`, `KeyframeModal.tsx`, `BuildPanel.tsx`, `ServoModal.tsx`, `RightPanel.tsx`):**
   - `MovementsPanel.tsx` updates its movement list label (`Custom movements`, `Movements`, or `Pi0 built-in movements`), shows `Vel RMSE` (`vel_rmse_rad_s`) and `failure_reasons`, renders `rad/s` for `control_mode === 'velocity'` joints in `Result`, and labels `360°` channels `360° continuous (velocity-controlled)` in `Pose`.
   - `KeyframeModal.tsx` authors both positional `180°` steps and `360°` velocity segments (`duration_ms` + `-1.0..+1.0` normalized speed with live `rad/s` preview).
   - `BuildPanel.tsx` validates blank `Robot Name` inline with `aria-invalid`, `aria-describedby`, and focus; `ServoModal.tsx` runs `calibrationFieldErrors()` (`lib/calibration.ts`) mirroring `schemas/assembly.py` bounds & integer rules.
   - `RightPanel.tsx` renders `.staged-card` Approve/Reject cards for pending items from `/api/ble/staged`, enforces `simulation_passed === true` in `Review Passing Run`, and locks physical/mirror controls when `execution_status === 'unknown_link_lost'`.
3. **Native `<dialog>.showModal()` Blue-Header Modals (`components/ui/Modal.tsx`):**
   - Uses browser-native top-layer rendering via `ref.current.showModal()` — giving automatic inert background, focus containment, and focus restoration without custom focus-trap libraries.
   - Intercepts the native `cancel` event (`e.preventDefault(); onClose()`) so `Esc` dismissal keeps React state synchronized.
   - Prevents scroll chaining with `dialog.nml-modal:modal { overscroll-behavior: contain; }` and `dialog.nml-modal::backdrop { overflow: hidden; overscroll-behavior: contain; }`.
3. **Native `<progress>` Bar (`design-system.css`):**
   - Uses `.nml-progress` with `appearance: none; border: 0 solid; overflow: clip;` and separate `::-webkit-progress-value` / `::-moz-progress-bar` selectors for deterministic progress fill.
4. **Standard Scrollbars (`design-system.css`):**
   - `.nml-scroll` uses standard `scrollbar-color: var(--nml-scroll-thumb) var(--nml-scroll-track);` paired with a `@supports not (scrollbar-color: auto)` WebKit scrollbar fallback (`14px` width).

---

### 4.3 Official Icon Asset Registry

All 15 PNG assets from `DevelopmentDoc/UIDesign/Icon/` are stored in `frontend/public/icons/`, copied into `frontend/dist/icons/` on build, and verified by `test_static_frontend_dist_and_all_icons_served`:

| File (`/icons/<name>`) | Dimensions | UI Component & Purpose |
| :--- | :---: | :--- |
| `AppIcon.png` | `1024×1024` | `<link rel="icon">` and `apple-touch-icon` in `frontend/index.html` |
| `MotionLabLogo.png` | `30×30` | Top-left brand logo in `Header.tsx` |
| `Sphere.png`, `Capsule.png`, `Box.png`, `Cylinder.png` | `69×69` | `Add Part` primitive tiles in `BuildPanel.tsx` → opens `PrimitiveModal` |
| `180servo.png`, `360servo.png` | `69×69` | `Add Part` servo tiles in `BuildPanel.tsx` → opens mandatory `ServoModal` (GPIO `20–27`) |
| `Select.png`, `Scale.png`, `Rotate.png`, `Move.png` | `69×69` | `Edit Part` Three.js `TransformControls` mode tiles (`Q`, `R`, `E`, `W`) |
| `SnapTo.png`, `Detach.png`, `Delete.png` | `69×69` | `Edit Part` hierarchy action tiles (`S`, `D`, `Delete`) |

---

### 4.4 State Management & 3D Viewport Architecture

#### Zustand Stores & Hooks
- **`useAssemblyStore` (`store/assemblyStore.ts`):** Manages the canonical `nml.assembly/1.0` draft, `past`/`future` Undo/Redo stacks (`HISTORY_LIMIT = 100`), `selectedId`, `dirty` flag, `addPrimitive`, `addServo` (throws on invalid or duplicate GPIO `20–27`), `updatePart`, `snapTo` (cycle-safe face alignment using `siteOffset`), `detach` (calls `computeWorldTransform()` in `lib/assembly.ts` using `THREE.Matrix4` composition along the full parent chain—including `MG90S_SHAFT_OFFSET_M` for `horn_mount`—to preserve exact world position and quaternion), and `deletePart` (removes entire subtree).
- **`useLabStore` (`store/labStore.ts`):** Syncs `profiles`, `gpioAllowlist`, `profileId`, `presetAssembly`, `movements`, `movementId`, `movement`, `simMode` (`pose_preview` | `physics_run`), live `SimStatusSnapshot`, `wsConnected`, `simLog`, and `previewTargets`. `saveMovement` consumes `saved.status` (or reloads via `simLoad`) so the active scheduler stays synchronized.
- **`useBleStore` (`store/bleStore.ts`):** Manages `BleStatus`, `devices` (always includes `MOCK_DEVICE`), `mirror` toggle (auto-cleared on `unknown_link_lost`), `staged` (`StagedBleItem[]` polled when `Physical Test` is open), `log`, `chat` history, and `isExecuting` helper.
- **`useUiStore` (`store/uiStore.ts`):** Manages `leftPanel` (`'build' | 'movements' | null`), `rightOpen` (with `NARROW_VIEWPORT_PX = 980` single-drawer auto-collapse), `tool`, `modal` discriminated union, `projectName`, `server` health, `orthographic` camera toggle, and auto-expiring `toasts`.
- **`useSimSocket` (`hooks/useSimSocket.ts`):** Bootstraps `/api/health`, `/api/presets`, and `/api/ble/status` on mount and maintains `WS /ws/sim` with exponential backoff (`500 ms` up to `8000 ms`).
- **`useShortcuts` (`hooks/useShortcuts.ts`):** Binds `Q`/`W`/`E`/`R` (Select/Move/Rotate/Scale), `S` (Snap To), `D` (Detach), `Delete`/`Backspace`, `Cmd/Ctrl+Z` & `Shift+Z` (Undo/Redo), `Space` (Play/Pause), and `Esc` / `Ctrl+.` (immediate BLE `Stop`).

#### Z-Up Three.js Viewport (`components/viewport/Viewport.tsx`, `RobotScene.tsx`)
- Aligns Three.js to MuJoCo's Z-up coordinate system once at module load: `THREE.Object3D.DEFAULT_UP.set(0, 0, 1)`.
- `<Canvas dpr={[1, 1.5]} shadows gl={{ antialias: true, preserveDrawingBuffer: true }}>` clamps GPU pixel density to `[1, 1.5]` for integrated GPU performance and preserves the drawing buffer so `.nml.zip` export can capture `canvas.toDataURL('image/png')`.
- **Two Rendering Modes in `Viewport` & `RobotScene`:**
  1. **World-Pose Override (`hasLiveBodies = true`):** `Viewport.tsx` sets `editable = leftPanel === 'build' && isSimIdle` so even `custom_assembly` consumes live `snapshot.bodies` during simulation playback or non-build tabs. When `!editable` and `snapshot.bodies` is populated, every part renders directly at its live MuJoCo world `pos` and `quat` (`toQuat(pose.quat)` converting `wxyz` → Three.js `xyzw`), with servo rotors rendered at `snapshot.bodies[id + '_rotor']`.
  2. **Editable Hierarchical Tree (`editable = true`):** Renders nested `<group>` nodes from `childrenByParent`, overlays `SnapSiteDots` on the selected part, and attaches `@react-three/drei`'s `<TransformControls>` (`translate` / `rotate` / `scale`, disabling scale for servos), committing changes back to `useAssemblyStore.updatePart` on `onMouseUp`.
  3. **Consistent Z-Up Primitive Alignment:** `PrimitiveMesh` applies `rotation={needsZUpAlign ? [Math.PI / 2, 0, 0] : [0, 0, 0]}` (`needsZUpAlign = part.kind === 'cylinder' || part.kind === 'capsule'`) internally so Three.js Y-axis cylinders/capsules align with MuJoCo Z-up identically in both live world-pose and editable tree modes.
- **`GizmoHelper` + `GizmoViewcube`:** Interactive top-right cube (`TOP`/`BOTTOM`/`FRONT`/`BACK`/`LEFT`/`RIGHT`) paired with `.viewcube` HTML overlay controls (orbit nudge arrows, roll arrows, home reset, and Perspective/Orthographic toggle).

---

### 4.5 Maintenance & Extension Recipes

#### Recipe 1: Adding a New Primitive or Servo Part Type
1. **Backend Schema (`schemas/assembly.py`):** Extend `PrimitiveNode.kind` or `ServoModuleNode.servo_model` `Literal[...]`, update `_validate_geometry` / `_validate_servo_modal_fields`, and add the part's `ModuleSpec` in `builder/catalog.py` (`BUILDER_MODULES`).
2. **MuJoCo Compiler (`builder/mjspec_compiler.py`):** Add the geometry mapping in `_GEOM_TYPE_MAP` or actuator construction branch in `compile_assembly()`.
3. **Frontend Types & Geometry (`frontend/src/api/types.ts`, `lib/assembly.ts`, `RobotScene.tsx`):** Update `PrimitiveKind` / `ServoModel`, `halfExtents()` / `DEFAULT_SIZES_MM`, and `PrimitiveMesh` / `ServoMesh`.
4. **UI Tile (`BuildPanel.tsx`, `public/icons/`):** Add a `69×69` icon to `frontend/public/icons/` and wire an `<IconTile>` in `BuildPanel.tsx`.
5. **Verify:** Add unit tests in `tests/unit/test_mjspec_compiler.py` and `frontend/src/test/app.test.tsx`.

#### Recipe 2: Adding a New Native Modal or Diagnostic Metric
1. **State (`store/uiStore.ts`):** Add a variant to `ModalState` (e.g., `| { type: 'myModal' }`).
2. **Component:** Create the modal component wrapping `<Modal>` (`components/ui/Modal.tsx`) using `--nml-*` classes (`.nml-field`, `.nml-input--light`, `.nml-modal__error`).
3. **Mount (`App.tsx`):** Render `{modal?.type === 'myModal' && <MyModal onClose={closeModal} />}`.
4. **Diagnostic Metric:** Add the field to `SimStatusSnapshot` (`schemas/simulation.py`), populate it in `WorkspaceState._frame_to_snapshot()` (`server/app.py`), mirror the field in `frontend/src/api/types.ts`, and display it inside `MovementsPanel.tsx` under `.diag__status` or the telemetry table.

#### Recipe 3: Extending REST or WebSocket Endpoints
1. **Backend (`server/app.py`):** Define a Pydantic request model if needed, register the route on `application` inside `create_app()`, and broadcast updated snapshots via `await state.broadcaster.broadcast(...)` when simulation state mutates.
2. **Frontend (`frontend/src/api/types.ts`, `api/client.ts`):** Add matching TypeScript interfaces and expose a typed method on `api` in `client.ts`.
3. **E2E Test:** Exercise the new route in `tests/integration/test_fullstack_e2e.py`.

#### Recipe 4: Rebuilding `frontend/dist/` for Distribution
Whenever `frontend/src/` or `frontend/public/` changes, rebuild the static bundle so FastAPI serves the updated UI without requiring Node.js at runtime:
```bash
cd NinjaMotionLab/frontend
npm run lint && npx tsc --noEmit && npx vitest run && npm run build
```
Confirm `frontend/dist/index.html`, `frontend/dist/assets/*`, and `frontend/dist/icons/*` are updated, then re-run `.venv/bin/pytest tests/integration/test_fullstack_e2e.py` from `NinjaMotionLab/`.

---

## 5. Appendix

### 5.1 REST API & WebSocket Endpoint Reference

All endpoints are served from `src/ninja_motion_lab/server/app.py` on `http://127.0.0.1:8765`:

| Method & Path | Request Body / Query | Response Payload / Notes |
| :--- | :--- | :--- |
| `GET /api/health` | — | `{status, version, mujoco_version, project_name}` |
| `POST /api/project/new` | `{project_name?}` | Stops playback, clears `custom_assembly` / custom movements / `custom_assets`, resets active profile to `pi0_spider`, returns `{ok, project_name, profiles, status}` |
| `GET /api/presets` | — | `{profiles: ProfileSummary[], servo_gpio_allowlist: [{gpio, header}]}` |
| `GET /api/presets/{profile_id}` | Path: `profile_id` | `{profile, assembly, movements}` (`404` if unknown) |
| `POST /api/builder/validate` | `RobotAssembly` JSON | `{valid, errors, warnings, assigned_gpios}` |
| `POST /api/builder/compile` | `RobotAssembly` JSON | Compiles `custom_assembly` via `MjSpec`/`MjVfs`, broadcasts snapshot; returns `{ok, profile, assembly, xml, nbody, njnt, nu, status}` (`422` if invalid) |
| `GET /api/movements` | Query: `profile_id` (default `pi0_spider`) | `{movements: [{id, label, step_count, origin, evidence}]}` |
| `GET /api/movements/{movement_id}` | Path: `movement_id`; Query: `profile_id` | Full `MovementDocument` JSON (`404` if unknown) |
| `POST /api/movements` | `SaveMovementRequest` | Validates against assembly (`422` on mismatch/empty), compiles duration (`600°/s`), resets SHA-256 evidence (`contract_checked=true`), reloads active scheduler & returns `{..., status}` |
| `POST /api/movements/{movement_id}/physical-validation` | Path: `movement_id`; Query: `profile_id`; Body: `{observer, surface, notes?}` | Requires `simulation_passed == true` matching current `(assembly_sha256, movement_sha256)` (`422` otherwise); sets `evidence.physically_validated=true` |
| `POST /api/sim/load` | `{profile_id, movement_id?}` | Validates `profile_id` & `movement_id` (`404` if unknown, `422` if assembly mismatch), compiles model, loads scheduler & initial pose, broadcasts `SimStatusSnapshot` |
| `POST /api/sim/preview` | `{gpio_targets_deg}` | Runs `mj_forward` Pose Preview without advancing time, broadcasts `SimStatusSnapshot` |
| `POST /api/sim/control` | `{action: play\|pause\|step\|cancel\|reset, mode: pose_preview\|physics_run}` | Controls playback loop / single step, broadcasts `SimStatusSnapshot` |
| `GET /api/sim/status` | — | Current `SimStatusSnapshot` |
| `POST /api/export/pi0` | `{profile_id, movement_id, confirm_360_calibrated}` | `{ok, movement_id, pi0_json, pi0_py, servo_calibration_json?, manifest, warnings}` (`422` `unsupported_control_mode` if unconfirmed/invalid `360°`) |
| `POST /api/package/export` | `{project_name, profile_id?, assembly?, movement_ids?, preview_png_base64?}` | Binary `application/zip` `.nml.zip` stream (`Content-Disposition: attachment`); supports both custom builds and presets (`pi0_spider` / `pi0_humanoid`) |
| `POST /api/package/import` | Multipart `file` (`.nml.zip`) | Enforces 25MB/64MB/256-entry caps, ZipSlip & bidirectional SHA-256, validates `model.xml` + `assets/*` + `compile_assembly` + movements before atomically replacing `custom_assembly` & returning `{ok, project_name, manifest, profile, assembly, movements, status}` |
| `GET /api/ble/status` | — | `BleStatus` (`mode`, `connected`, `device_id`, `robot_info`, `pin_check`, `execution_status`, `logs`) |
| `GET /api/ble/staged` | — | Lists pending/processed MCP staged requests from `.nml_state/staged_ble.json` (`{items}`) |
| `POST /api/ble/staged/{item_id}/approve` | Path: `item_id`; Body: `{user_confirmed}` | Requires `user_confirmed=true` (`403` otherwise); executes staged `run_lockstep` or `save_action` and marks item `"approved"` |
| `POST /api/ble/staged/{item_id}/reject` | Path: `item_id` | Marks staged item `"rejected"` (`404` if unknown) |
| `POST /api/ble/scan` | — | `{devices: BleDeviceEntry[], status}` (always includes `mock-pi0`) |
| `POST /api/ble/connect` | `{device_id}` | Connects mock or `bleak` GATT client (with `disconnected_callback`), checks GPIO compatibility (`502` on BLE failure) |
| `POST /api/ble/disconnect` | — | Disconnects active client and returns `BleStatus` |
| `POST /api/ble/run` | `{profile_id, movement_id, user_confirmed}` | Requires `user_confirmed=true` (`403` otherwise); verifies `360°` `center_pulse == stop_pulse_us`, runs Lockstep Sync + marks `deployed=true` on real BLE |
| `POST /api/ble/mirror` | `{moves_deg}` | Validates finite `[-90, 90]`, assembly-assigned `mg90s_180` pin, `cal_180` bounds, and `evaluate_pins()`; sends `< 500 B` single-packet `move_pins` |
| `POST /api/ble/stop` | — | Dispatches BLE `stop` **first**, stops simulation playback, and broadcasts `cancelled` |
| `POST /api/ble/save-action` | `{action_name, profile_id, movement_id, overwrite, user_confirmed}` | Requires `user_confirmed=true` (`403` otherwise); waits for Pi0 `action_save_status` ACK + marks `deployed=true` only on real BLE ACK |
| `POST /api/ble/chat` | `{text}` | Sends BLE `chat` query, returns `{ok, reply, stock_pi0_note}` |
| `WS /ws/sim` | — | Enforces loopback `Host` & `Origin` before `accept()` (`1008` on reject); sends initial `SimStatusSnapshot` and broadcasts at ~30 Hz (`0.25s` timeout) |

---

### 5.2 Complete `lab.*` MCP Tool Reference

Registered in `src/ninja_motion_lab/mcp_server/server.py` and implemented in `tools.py`:

| MCP Tool Name | Arguments | Purpose & Safety Behavior |
| :--- | :--- | :--- |
| `lab.list_profiles` | — | List bundled `pi0_spider`, `pi0_humanoid`, and saved `custom_assembly` profiles |
| `lab.list_modules` | — | Return `BUILDER_MODULES` catalog (primitives + MG90S `180°`/`360°`) |
| `lab.validate_assembly` | `assembly_json: dict` | Validate `RobotAssembly` tree, mesh paths, and unique BCM GPIO `20–27` |
| `lab.save_assembly_revision` | `assembly_json: dict, profile_id: str = "custom_assembly"` | Validate and store assembly revision in `LabToolContext.assemblies` |
| `lab.compile_robot` | `assembly_json: dict` | Compile via `MjSpec` + `MjVfs`, returning `nbody`, `njnt`, `nu`, and GPIO maps |
| `lab.configure_simulation` | `config_json: dict` | Update `SimulationConfig` (`timestep_s` honored at compile, `control_interval_s`, resource caps, fall thresholds) |
| `lab.import_movement` | `pi0_defaults_json: dict, profile_id: str = "pi0_spider"` | Import Pi0 defaults JSON pack via `import_pi0_defaults_dict` |
| `lab.save_movement_revision` | `movement_json: dict` | Validate `MovementDocument` + assembly pins/modes, compute SHA-256 digests, set `evidence.contract_checked = True`, save revision |
| `lab.validate_movement` | `movement_json: dict` | Validate `nml.movement/1.0` + assembly compatibility and compute exact `duration_ms` |
| `lab.run_simulation` | `profile_id?, movement_id?, assembly_json?, gpio_targets_rad?, steps = 250` | Run bounded, output-budgeted headless MuJoCo physics simulation using `model.opt.timestep`, evaluate `simulation_passed`, create `SimulationJob` + `SimulationResult` |
| `lab.get_job` | `job_id: str` | Retrieve `SimulationJob` status and linked `result_id` |
| `lab.cancel_job` | `job_id: str` | Cooperatively signal active `RunSupervisor.cancel()` and preserve terminal job states (`completed`, `failed`, `cancelled`) |
| `lab.get_result` | `result_id: str` | Retrieve full `SimulationResult` (RTF, tilt, `fell_over`, `simulation_passed`, `failure_reasons`, `rmse_rad`, `vel_rmse_rad_s`, `saturated_actuators`, `evidence`) |
| `lab.compare_results` | `result_id_a: str, result_id_b: str` | Compute `delta_rmse_rad`, `delta_max_tilt_rad`, and fall comparison between two runs |
| `lab.export_movement` | `profile_id: str, movement_id: str, confirm_360_calibrated: bool = False` | Export paired `.pi0.json` + `.pi0.py` (or gated `360°` `.pi0.py` + `servo_calibration_json`) |
| `lab.get_device_status` | — | Return staged-only BLE status read from `.nml_state/staged_ble.json` (`staged_tests`, `staged_actions`) |
| `lab.prepare_physical_test` | `profile_id: str, movement_id: str` | Stage physical test to `.nml_state/staged_ble.json` (`status: "awaiting_human_confirmation"`, `requires_human_confirmation: true`) |
| `lab.get_physical_test` | `test_id: str` | Inspect staged physical test record (reflecting `.nml_state/staged_ble.json` approval/rejection) |
| `lab.stop_physical_test` | `test_id: str \| None = None` | Mark a staged physical test as `stopped` in `.nml_state/staged_ble.json` |
| `lab.stage_save_action` | `action_name, profile_id, movement_id, overwrite = False` | Stage `save_action` payload to `.nml_state/staged_ble.json` (`status: "awaiting_human_confirmation"`) |
| `lab.send_agent_chat` | `prompt: str` | Stage read-only chat query with `STOCK_PI0_CHAT_NOTE` |

---

### 5.3 MG90S Hardware-to-MuJoCo Parameter Mapping

Source: `src/ninja_motion_lab/builder/catalog.py` & `mjspec_compiler.py`:

| Physical Parameter | Constant / Value | MuJoCo Mapping (`MjSpec`) |
| :--- | :--- | :--- |
| Housing dimensions (`22.5 × 12.0 × 28.5 mm`) | `MG90S_HOUSING_HALF_M = (0.01125, 0.0060, 0.01425)` | `stator` box geom half-extents (m) |
| Mounting flange (`32.5 × 12.0 × 2.5 mm`) | `MG90S_FLANGE_HALF_M = (0.01625, 0.0060, 0.00125)` | `flange` box geom at `pos=[0, 0, 0.006]` |
| Output shaft offset | `MG90S_SHAFT_OFFSET_M = (0.0055, 0.0, 0.0155)` | Child `rotor` body local position |
| Total mass (`13.4 g`) | `MG90S_MASS_KG = 0.0134` | `stator.mass = 0.85 * 0.0134`, `rotor.mass = 0.15 * 0.0134` |
| Stall torque (`~1.8 kgf·cm`) | `MG90S_STALL_TORQUE_NM = 0.18` | `act.forcerange = [-0.18, 0.18]` N·m |
| Reflected rotor armature | `MG90S_ARMATURE = 5e-5` | `joint armature=5e-5` |
| Passive hinge damping | `MG90S_PASSIVE_DAMPING = 0.001` | `joint damping=0.001` |
| `180°` positional actuator | `MG90S_180_KP = 3.5`, `MG90S_180_DAMPRATIO = 0.6` | `act.set_to_position(kp=3.5, dampratio=0.6)`, `ctrlrange=[lo_rad, hi_rad]` (`compiler.degree=False`) |
| `360°` continuous actuator | `MG90S_360_KV = 0.05`, `max_rad_s = 10.5` | `act.set_to_velocity(kv=0.05)`, `ctrlrange=[-max_rad_s, max_rad_s]` |

---

### 5.4 BLE Framing Byte-Layout Reference

Source: `src/ninja_motion_lab/ble/chunker.py` (little-endian `struct` formats):

| Packet Type | Byte `0` | Struct Format | Header Bytes | Payload / Semantics |
| :--- | :---: | :--- | :---: | :--- |
| **Single-Packet** | UTF-8 JSON (`!= 0x01..0x03`) | Raw UTF-8 | `0 B` | Inbound `<= 500 B` or outbound `<= 160 B` |
| **HEADER** (`PACKET_HEADER`) | `0x01` | `<BIHII` | `15 B` | `type (u8)`, `transfer_id (u32)`, `total_chunks (u16)`, `crc32 (u32)`, `total_len (u32)` |
| **DATA** (`PACKET_DATA`) | `0x02` | `<BIH` + chunk | `7 B` + data | `type (u8)`, `transfer_id (u32)`, `seq (u16)`, followed by up to `500 B` (inbound) or `160 B` (outbound) |
| **EOF** (`PACKET_EOF`) | `0x03` | `<BIH` | `7 B` | `type (u8)`, `transfer_id (u32)`, `total_chunks (u16)`; receiver verifies length & IEEE CRC32 |

---

### 5.5 Future `NinjaRobotPi5` 5-Gate Extensibility Specification

`NinjaRobotPi5` uses single-endpoint `servo.move` v1.0.0 (`gpio12`, `gpio13`, `hat_pwm0`–`hat_pwm15`) with a 10 s timeout, which cannot natively preserve Pi0's concurrent multi-servo timing. Pi5 export remains intentionally locked until all five gates documented in [NinjaMotionLab_PRD_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_261124.md#L154-L162) pass:

1. **Confirmed Hardware Topology & Profile:** Verified physical mapping of named Pi5 joints to `gpio12`/`gpio13`/`hat_pwm0`–`hat_pwm15`.
2. **Supported Public Grouped Consumer:** Ratified `NinjaRobotPi5` public multi-servo consumer honoring `safety.py` motion locks.
3. **Concurrent Group Timing Conformance:** Proven simultaneous start, per-axis hold, and max-duration step advancement within hardware tolerances.
4. **Mocked Fault & Stop Recovery:** Verified handling of disabled endpoints, motion-lock contention, 10 s timeouts, and mid-group cancellation.
5. **Authorized Physical Pi5 Validation:** Supervised physical single-joint, pose, stand, and gait trials on real Pi5 hardware.

---

### 5.6 External Documentation & Workspace Source Links

- **Workspace Specifications & User Manual:**
  - [README.md](README.md) — End-user manual, quickstart, and visual guide
  - [NinjaMotionLab_Audit_261125.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_Audit_261125.md) — 2026-11-25 audit report (`D01`–`D04`, `U01`–`U04`, `C01`–`C25`)
  - [NinjaMotionLab_PRD_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_261124.md)
  - [NinjaMotionLab_Implemetation_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md)
  - [NinjaMotionLab_PRD_revised_261117.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md) *(superseded pre-rebuild draft; intentionally excluded from `motionlab_wiki` ingestion)*
- **External Specifications & Libraries:**
  - MuJoCo Python Bindings (`MjSpec`, `MjVfs`) & XML Reference: <https://mujoco.readthedocs.io/en/stable/python.html>, <https://mujoco.readthedocs.io/en/stable/XMLreference.html>
  - Model Context Protocol (`stdio` transport): <https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#stdio>
  - Bleak Cross-Platform BLE: <https://bleak.readthedocs.io/>
  - React Three Fiber & Drei: <https://r3f.docs.pmnd.rs/>, <https://drei.docs.pmnd.rs/>
  - Zustand State Management: <https://zustand.docs.pmnd.rs/>

---

<a id="maintain-project-knowledge"></a>

## 6. Project Instructions, Agent Skills & LLM Wiki Synchronization

Ninja Motion Lab ships synchronized repository instructions, reusable Agent Skills, and a standalone **OKF v0.2** (`llmwiki`) knowledge base under `motionlab_wiki/` so both human developers and AI coding assistants work from one verified source of truth.

### 6.1 AI Coding Tool Entry Points & Agent Skills

| Tool | Instruction Entry Point | Skill Discovery Path | MCP Config File (`./run.sh --setup-mcp`) |
| :--- | :--- | :--- | :--- |
| **OpenAI Codex** | [AGENTS.md](AGENTS.md) | `.agents/skills/*/SKILL.md` | `.codex/config.toml` |
| **Google Antigravity** | [AGENTS.md](AGENTS.md) | `.agents/skills/*/SKILL.md` | `.agents/mcp_config.json` |
| **Claude Code** | [CLAUDE.md](CLAUDE.md) (`@AGENTS.md`) | `.claude/skills/*/SKILL.md` (wrappers pointing to `.agents/skills/`) | `.mcp.json` |

Four project skills govern all Ninja Motion Lab engineering and knowledge work:

| Skill | Canonical Path | Purpose |
| :--- | :--- | :--- |
| `motionlab-development` | [.agents/skills/motionlab-development/SKILL.md](.agents/skills/motionlab-development/SKILL.md) | End-to-end feature/fix workflow across backend (`src/ninja_motion_lab/`), frontend (`frontend/`), schemas, MuJoCo `MjSpec`, presets, BLE, and MCP, ending with validation and mandatory docs/wiki sync. |
| `motionlab-validation` | [.agents/skills/motionlab-validation/SKILL.md](.agents/skills/motionlab-validation/SKILL.md) | Focused and full QA verification matrix for backend (`ruff`, `mypy --strict`, `pytest`), frontend (`typecheck`, `lint`, `vitest`, `build`), live server smoke check, and wiki (`llmwiki lint --strict`). |
| `motionlab-docs-sync` | [.agents/skills/motionlab-docs-sync/SKILL.md](.agents/skills/motionlab-docs-sync/SKILL.md) | Mandatory synchronization workflow across `README.md`, `DevelopmentGuide.md`, and `motionlab_wiki/` (byte-identical raw snapshots, `llmwiki` plan/apply, semantic review, and `llmwiki lint --strict`). |
| `motionlab-wiki-query` | [.agents/skills/motionlab-wiki-query/SKILL.md](.agents/skills/motionlab-wiki-query/SKILL.md) | Read-only knowledge retrieval from `motionlab_wiki/` via `.venv/bin/llmwiki search` (or `uv run --offline --no-sync llmwiki search`), checking provenance, hashes, and semantic review status. |

---

### 6.2 Canonical Raw Source Map (`motionlab_wiki/raw/`)

`motionlab_wiki/` is a standalone OKF v0.2 `llmwiki` project managed from `motionlab_wiki/` via `.venv/bin/llmwiki` (or `uv run --offline --no-sync llmwiki`). Active canonical source documents map to byte-identical raw snapshots as follows:

| Repository Original | Wiki Raw Snapshot (`motionlab_wiki/raw/...`) | Category |
| :--- | :--- | :--- |
| [README.md](README.md) | `motionlab_wiki/raw/articles/readme-v1.md` | `articles` |
| [DevelopmentGuide.md](DevelopmentGuide.md) | `motionlab_wiki/raw/articles/development-guide-v1.md` | `articles` |
| [DevelopmentDoc/NinjaMotionLab_PRD_261124.md](DevelopmentDoc/NinjaMotionLab_PRD_261124.md) | `motionlab_wiki/raw/notes/prd-261124-v1.md` | `notes` |
| [DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md](DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md) | `motionlab_wiki/raw/notes/implementation-plan-261124-v1.md` | `notes` |
| [DevelopmentDoc/NinjaMotionLab_Audit_261125.md](DevelopmentDoc/NinjaMotionLab_Audit_261125.md) | `motionlab_wiki/raw/notes/audit-report-261125-v1.md` | `notes` |

> [!NOTE]
> `DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md` is a superseded pre-rebuild draft and is **intentionally excluded** from active `motionlab_wiki` ingestion.

---

### 6.3 Mandatory Documentation & Wiki Synchronization Checklist

Whenever a feature, schema, REST/WebSocket endpoint, MCP tool, BLE protocol behavior, UI flow, or setup step is added or refined in `NinjaMotionLab/`, you **MUST** complete every step below in the **same development workflow** (never as an optional follow-up):

1. **Update Canonical Manuals:** Update [README.md](README.md) (user workflows, requirements, CLI/MCP instructions, troubleshooting) and [DevelopmentGuide.md](DevelopmentGuide.md) (architecture, schemas, API/MCP tables, file tree, QA commands) to match the verified code and tests.
2. **Sync Raw Wiki Snapshots:** For each modified original mapped in Section 6.2, copy a **byte-identical** snapshot into `motionlab_wiki/raw/` (using `-v1.md` for initial staging, or incrementing to `-v2.md`, `-v3.md`, etc. when updating an already-registered snapshot—never mutate an already-registered raw snapshot in place). Verify byte equality on both files:
   ```bash
   cmp -s README.md motionlab_wiki/raw/articles/readme-v<N>.md && shasum -a 256 README.md motionlab_wiki/raw/articles/readme-v<N>.md
   ```
3. **Register & Ingest via `llmwiki` Plan:** From `motionlab_wiki/`:
   ```bash
   .venv/bin/llmwiki doctor
   .venv/bin/llmwiki source add raw/articles/<snapshot>.md
   .venv/bin/llmwiki source status
   .venv/bin/llmwiki source normalize <source_id>   # when needed
   .venv/bin/llmwiki plan validate .llmwiki/plans/<plan>.yaml
   .venv/bin/llmwiki plan diff .llmwiki/plans/<plan>.yaml
   .venv/bin/llmwiki plan apply .llmwiki/plans/<plan>.yaml --approve
   ```
4. **Run Semantic Review:** For every created or updated sourced wiki page, run `.venv/bin/llmwiki review prepare <page>`, verify claims honestly against the registered source snapshot, and apply a validated v2 plan adding the `semantic_review` record (identifying the reviewer honestly—never fabricating `human:` events).
5. **Verify Strict Wiki Lint & Retrieval:**
   ```bash
   .venv/bin/llmwiki lint --strict
   .venv/bin/llmwiki link check
   .venv/bin/llmwiki index check
   .venv/bin/llmwiki search "<changed topic>"
   ```
   Confirm `0` errors and `0` warnings under `--strict` before handoff.
