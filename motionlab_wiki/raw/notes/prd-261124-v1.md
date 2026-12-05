# Ninja Motion Lab — Product Requirements Document (PRD)

**Document Version:** `2026-11-24` (Architecture Rebuild Baseline)  
**Target Product:** Ninja Motion Lab (`ninja-motion-lab`)  
**Companion Implementation Guide:** [NinjaMotionLab_Implemetation_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/NinjaMotionLab_Implemetation_261124.md)  
**Prior Baseline (Superseded):** [NinjaMotionLab_PRD_revised_261117.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md)

---

> ### How to Read This Document (Evidence Tier Legend)
>
> Every technical claim, design choice, and benchmark target in this PRD is labeled so both non-technical stakeholders and engineers know what is already proven versus what is planned:
> - **[Verified Fact]** — Directly confirmed in inspected local repository source code, PyPI/GitHub release metadata, or official protocol/hardware specifications.
> - **[Technical Assumption]** — Reasonable engineering estimate or physical modeling approximation that must be benchmarked or measured during implementation.
> - **[Recommendation]** — User-confirmed architectural decision or product design requirement adopted for Ninja Motion Lab.

---

## 1. Ninja Motion Lab Overview

### 1.1 Vision & Plain-English Summary

**Ninja Motion Lab** is a standalone, easy-to-install local application for **building 3D robots, simulating real-world physics, and safely testing movements on physical NinjaRobotPi0 hardware**.

Think of it as a **flight simulator for Ninja Robots**:
- **For makers, students, and educators:** You can build a robot visually on screen out of simple shapes (boxes, spheres, capsules, cylinders) and MG90S servo motors, or load the bundled **NinjaRobotPi0 Humanoid** and **Spider** robots, test whether a walking or dancing sequence actually works under real gravity and friction, save the entire robot and its movements as a single shareable `.nml.zip` file, and run it directly on a physical robot over Bluetooth.
- **For developers and AI coding assistants:** Both human users (via the browser UI and CLI) and AI tools (**OpenAI Codex**, **Claude Code**, and **Google Antigravity** via the Model Context Protocol, **MCP**) talk to the exact same local physics and validation service.

### 1.2 Why Rebuild the Architecture?

Comparing our earlier [261117 PRD](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md) against the actual `NinjaRobotPi0` codebase, `RoboticsRepoReference/mujoco` checkout, and target Intel Mac mini hardware revealed five decisive architectural upgrades:

1. **Interactive 3D Builder + Zero-OpenGL-Friction Backend (`FastAPI` + Static Three.js Web UI):**  
   - **[Verified Fact]** Native `mujoco.viewer` / `mujoco-studio` bindings provide no built-in CAD transform gizmos (Move, Rotate, Scale, Snap To), and on macOS `mujoco.viewer.launch_passive` requires the special `mjpython` launcher due to Cocoa main-thread OpenGL restrictions (`RoboticsRepoReference/mujoco/doc/python.rst:104-109`).  
   - **[Recommendation]** Run **headless MuJoCo** inside a local Python backend (`FastAPI` + `uvicorn` + `websockets` + `bleak` + `mcp` on `http://127.0.0.1:8765`) serving a **pre-built static React + TypeScript + Three.js (`@react-three/fiber` + `@react-three/drei` `TransformControls` + `zustand`) Web UI** (`frontend/dist/`) in the user's default browser. End users need **zero Node.js or npm installation**, and macOS `mjpython` restrictions vanish completely.
2. **Intel Mac mini Out-of-the-Box Wheel Support (`mujoco==3.10.0`):**  
   - **[Verified Fact]** Querying PyPI (`https://pypi.org/pypi/mujoco/json` and `mujoco-core/json`) confirms that **`mujoco==3.10.0`** (published `2026-06-22`) is the **final PyPI release shipping prebuilt Intel macOS (`macosx_10_16_x86_64`) wheels** (~7.3 MB). Starting with `3.11.0` through `4.0.1`, PyPI provides only `arm64` wheels on macOS, which forces Intel Macs into source compilation requiring Xcode Command Line Tools, CMake, and universal `.dmg` framework linking.  
   - **[Verified Fact]** `mujoco==3.10.0` already includes 100% of Ninja Motion Lab's core engine APIs (`MjSpec`, `MjVfs` added in `3.8.1`, `attach`/`copy_during_attach`, `<option integrator="implicitfast"/>`, `<position dampratio="1">` added in `3.1.6`, `<velocity>`, `mjSTATE_INTEGRATION`).  
   - **[Recommendation]** Pin **`mujoco==3.10.0`** uniformly across all platforms (`macosx_10_16_x86_64`, `macosx_11_0_arm64`, `win_amd64`, `manylinux_2_27_x86_64`) on Python 3.11–3.12, with forward-compatibility guards (`hasattr(spec.compiler, "savecompiled")`) for MuJoCo 4.0.x.
3. **Mandatory GPIO 20–27 Servo Creation Workflow:**  
   - **[Verified Fact]** `NinjaRobotPi0` addresses servos exclusively by Broadcom (**BCM**) GPIO pin numbers, with **GPIO `20`–`27`** (`40-pin` header pins `38, 40, 15, 16, 18, 22, 37, 13`) as the standard 8-servo bank (`NinjaRobotPi0/DevelopmentPlanDoc/HumanoidBuildinMovements.md:102-111`).  
   - **[Recommendation]** Whenever a user adds a servo in the 3D Robot Builder, a mandatory modal collects the BCM GPIO pin (`20`–`27`, preventing duplicates), Joint Name/ID, Mounting Sign (`+1`/`-1`), and editable calibration—ensuring every custom robot is immediately hardware-mappable.
4. **Full `NinjaRobotPi0` BLE Bridge (`NinjaAgent`, Lockstep Sync, Live Mirror, `save_action`):**  
   - **[Verified Fact]** Stock `NinjaRobotPi0` BLE (`dispatcher.py:202-260`) supports `robot_info`, `execute`, `hal`, `save_action`, `stop`, and `chat`, **but `chat` returns `NinjaAgent`'s text reply without calling `execute_action_plan`** (unlike HTTP `POST /api/agent/chat` in `web_server.py:818-824`).  
   - **[Recommendation]** Remain 100% compatible with unmodified stock `NinjaRobotPi0` via `bleak` while supporting all four workflows: **Lockstep Sequence Sync** (`execute` with `explain: false` synced on `execution_status: "started"`), **Live Keyframe/Pose Mirror**, **`save_action`** (teaching `NinjaAgent` new movements), and **BLE `chat`** (with clear UI status explaining stock chat-only behavior plus an optional non-invasive Pi0 `dispatcher.py` enhancement note).
5. **Verified `pi0servo` Easing Keys & One-Script `.nml.zip` Portability:**  
   - **[Verified Fact]** Inspecting `NinjaRobotPi0/pi0servo/src/pi0servo/motion/easing.py:106-114` caught a critical bug in the 261117 PRD: valid easing keys are `"linear"`, `"ease_in_cubic"`, `"ease_out_cubic"`, and `"ease_in_out_cubic"`—whereas `"in_cubic"` and `"out_cubic"` silently fall back to `"ease_in_out_cubic"` in `multi_servos.py:183`.  
   - **[Recommendation]** Emit exact `pi0servo` easing keys, bundle pre-built UI assets behind one-script installers (`install.sh` / `install.ps1` using `uv` with `venv`+`pip` fallback), and package projects into shareable **`.nml.zip`** archives.

### 1.3 High-Level Ecosystem Architecture

```mermaid
flowchart LR
    User["User Browser (Three.js 3D Builder + Sim UI)"] -->|"HTTP + WebSocket (127.0.0.1:8765)"| Backend["Local Python Backend (FastAPI + uvicorn)"]
    AI["AI Coding Tools (Codex / Claude Code / Antigravity)"] -->|"MCP stdio (JSON-RPC 2.0)"| Backend
    Backend -->|"MjSpec + MjVfs + mj_forward / mj_step"| MuJoCo["Headless MuJoCo 3.10.0 Engine"]
    Backend -->|"Import / Export (.nml.zip, .pi0.json, .pi0.py)"| Storage["Local Project Workspace"]
    Backend -->|"bleak GATT (Service 00000001-... + CRC32 Chunks)"| Pi0["Physical NinjaRobotPi0 (SafeExecutor + NinjaAgent)"]
```

### 1.4 Four-Tier Artifact Evidence Model

To ensure neither a human user nor an AI coding agent ever confuses an uncalibrated 3D animation with a physically tested robot behavior, Ninja Motion Lab tracks four independent evidence states on every movement artifact (`nml.movement/1.0`):

| Tier | Field Name | Exact Meaning & System Invariant (**Recommendation**) |
| :--- | :--- | :--- |
| **1. Contract Checked** | `contract_checked` | Passed structural schema checks, BCM GPIO `20`–`27` pin mapping, angle bounds, and schedule representability for a target adapter (e.g., `pi0_default` or `canonical`). |
| **2. Simulation Tested** | `simulation_tested` | Completed a bounded MuJoCo physics run (`complete: true`) under a recorded engine version (`3.10.0`), profile SHA-256 hash, initial pose, and environment config. *Note: A run counts as Simulation Tested even if the robot tipped over—diagnostics report the fall.* |
| **3. Physically Validated** | `physically_validated` | Recorded only after an authorized physical trial on real hardware confirms tracking error, timing, and stability match tolerances for a specific assembly and surface. |
| **4. Deployed** | `deployed` | Recorded only when the movement is explicitly saved via `save_action` or run through a human-confirmed BLE execution (`Run on Robot`) on a connected physical device. |

> **Strict Safety Invariant:** These four fields are **never collapsed into a single green "Safe" badge**. Passing MuJoCo simulation can never automatically grant `physically_validated` or `deployed` status.

---

## 2. Product Goals and Success Metrics

All numerical acceptance targets below are **[Recommendation]** / **[Technical Assumption]** benchmarks to be verified on the reference hardware during qualification:

| Goal ID | Product Goal | Measurable Success Metric / KPI | Verification Method |
| :--- | :--- | :--- | :--- |
| **G-01** | **Zero-Friction 3D Robot Building with Hardware Pin Integrity** | Users visually assemble, transform (`Move`, `Rotate`, `Scale`, `Snap To`, `Detach`, `Undo`, `Redo`, `Delete`), save, and reopen custom robots using 4 primitives + MG90S `180°` and `360°` servos. 100% of created servos enforce unique BCM GPIO `20`–`27` assignment via the creation modal. | Playwright UI E2E + `MjSpec` compiler fixture suite |
| **G-02** | **Lossless Pi0 Built-In Movement Reuse** | Import 100% of stock `NinjaRobotPi0` defaults: **37 Humanoid sequences (1,278 steps)** and **20 Spider sequences (566 steps)** with 0 lost steps, exact signed degree preservation, and deterministic S/M/F timing (rounding delta ≤ 0.5 ms; angle round-trip error ≤ 10⁻⁶ rad). | Golden fixture unit tests against `humanoid_defaults.json` & `spider_defaults.json` |
| **G-03** | **Actionable Real-World Physics Simulation** | Distinct **Pose Preview** (`mj_forward`) vs **Physics Run** (`mj_step` at 2 ms / 500 Hz, 10 ms / 100 Hz control, `implicitfast`, `dampratio="1"`, `armature`, passive `damping`, `forcerange`) tracks joint error, torque saturation, contacts, and base tilt across bundled and custom topologies. | Headless physics regression tests + state checkpoint determinism checks |
| **G-04** | **Deterministic Sim-to-Real Pi0 Hardware Export** | Exported `.pi0.json` passes `builtin_movements.py` validation 100%; exported `.pi0.py` runs under `SafeExecutor` using `robot.servos.move_pins(...)` and verified `pi0servo` easing keys (`"ease_in_cubic"`, `"linear"`, `"ease_out_cubic"`, `"ease_in_out_cubic"`). `360°` velocity channels cleanly block `.pi0.json` (`unsupported_control_mode`) while supporting gated `.pi0.py` export. | `NinjaRobotPi0` conformance fixtures & export round-trip tests |
| **G-05** | **First-Class AI Integration (MCP)** | `--setup-mcp` configures **OpenAI Codex** (`.codex/config.toml`), **Claude Code** (`.mcp.json`), and **Google Antigravity** (`.agents/mcp_config.json`). Each client completes an automated build → validate → simulate → inspect → export → BLE stage loop over `stdio` with 0 `stdout` pollution. | Live MCP `stdio` handshake & tool-loop integration tests |
| **G-06** | **Reliable Stock `NinjaRobotPi0` BLE & `NinjaAgent` Bridge** | Connect via `bleak` to unmodified stock Pi0, verify `robot_info` pin subset (`required_pins ⊆ servos.gpio_pins`), run **Lockstep Sequence Sync**, **Live Pose Mirror**, **`save_action`**, and **BLE `chat`**, and halt motion via `stop` (≤ 250 ms request dispatch). | Mocked BLE fault-injection suite + supervised physical Pi0 trials |
| **G-07** | **One-Script Portability & Shareable `.nml.zip` Bundles** | Single-command `install.sh` / `install.ps1` installs Python 3.11–3.12 + `mujoco==3.10.0` with **zero Node.js/npm** and **zero Xcode/CMake** on clean Intel Mac mini, Apple Silicon Mac, Windows x86-64, and Linux x86-64. `.nml.zip` exports reopen intact on a second machine. | Clean-VM / clean-host install tests + cross-machine `.nml.zip` import test |
| **G-08** | **Smooth Performance on Intel Core i5 (16 GB RAM)** | On Mac mini Intel Core i5 (16 GB RAM, Intel UHD 630) and comparable x86-64 PC (16 GB RAM): 3D viewport ≥ 30–60 FPS (DPR clamped `[1, 1.5]`), headless physics **RTF ≥ 1.0** (simulated time ÷ wall time), peak total RAM **≤ 1.5 GB**. | Reference host benchmark harness |
| **G-09** | **Deterministic Local Repeatability** | Across 10 consecutive reruns of any fixture on the same host, fall/contact classifications are 100% identical and max joint-angle deviation is **≤ 10⁻⁶ rad**. | Repeatability CI check using `mjSTATE_INTEGRATION` |
| **G-10** | **Accessibility & Honest Safety UX** | 100% of core authoring, simulation, modal pin selection, diagnostics tables, and BLE controls work via keyboard with WCAG 2.2 AA contrast and non-color-only indicators; estimated physics parameters are always flagged. | Keyboard & contrast audit + UI state tests |

---

## 3. Target Users and Use Cases

### 3.1 Target Personas

| Persona | Technical Background | Primary Goal in Ninja Motion Lab | Key Product Value |
| :--- | :--- | :--- | :--- |
| **Maker / Student** | Non-technical or beginner | Build a custom legged or wheeled robot visually, test movements without breaking plastic gears, and share creations with friends. | Drag-and-snap 3D builder, simple GPIO `20`–`27` popup guide, one-click simulation, single `.nml.zip` sharing. |
| **Robotics Educator** | Curriculum / classroom facilitator | Demonstrate how gravity, torque limits, center of mass, and speed modes (`S`/`M`/`F`) affect real robot walking vs. browser cartoons. | Pre-loaded Humanoid (37 moves) and Spider (20 moves), side-by-side target vs. actual angle charts, clear "Estimated vs. Physically Validated" badges. |
| **Robotics Developer** | Python / firmware engineer | Prototype custom Pi0 topologies (2–8 servos), tune step timings, compare physics runs, and export clean `SafeExecutor` Python scripts. | Deterministic `nml.movement/1.0`, exact `pi0servo` compiler, headless CLI, Lockstep BLE sync, and `save_action` deployment. |
| **AI-Assisted Developer** | Uses Codex / Claude Code / Antigravity | Ask an AI coding agent to design a robot assembly, sweep movement parameters, detect falls in MuJoCo, and stage hardware tests. | Native MCP `stdio` server (`lab.*` tools) + `--setup-mcp` auto-configuration for all three major AI tools. |
| **Hardware Safety Reviewer** | Lab / classroom safety lead | Inspect generated code, pin wiring, and initial poses before allowing students to run movements on physical LiPo/5V-powered hardware. | Explicit initial-pose checks, `robot_info` pin-conflict blocking, human-confirmed `Run on Robot`, and prominent `Stop` button. |

### 3.2 End-to-End User Journey

```mermaid
flowchart TD
    Start["Launch Ninja Motion Lab (./run.sh or run.ps1)"] --> Choice{"Start Mode"}
    Choice -->|"Open Preset"| Preset["Load Pi0 Humanoid (37 moves) or Spider (20 moves)"]
    Choice -->|"Build Custom"| Builder["3D Builder: Add Primitives + MG90S Servos"]
    Builder --> Modal["Mandatory Servo Modal: Assign BCM GPIO 20-27 + Calibration"]
    Modal --> Transform["Move / Rotate / Scale / Snap To / Undo-Redo"]
    Transform --> Compile["Compile MjSpec + MjVfs into MuJoCo 3.10.0 Model"]
    Preset --> SimMode
    Compile --> SimMode{"Simulation Mode"}
    SimMode -->|"Pose Preview"| Forward["mj_forward (Instant Kinematics + Contact Check)"]
    SimMode -->|"Physics Run"| Step["mj_step (500 Hz Physics + Gravity + Stall Torque)"]
    Step --> Inspect["Inspect Tracking Error, Saturation, and Fall Diagnostics"]
    Inspect -->|"Needs Tuning"| EditMove["Revise Movement or Servo Calibration"]
    EditMove --> SimMode
    Inspect -->|"Ready to Share / Run"| ExportChoice{"Output Action"}
    ExportChoice -->|"Share Project"| Zip["Save Portable .nml.zip Bundle"]
    ExportChoice -->|"Export Code"| Pi0Files["Export .pi0.json + .pi0.py + Manifest"]
    ExportChoice -->|"Run on Hardware"| BLE["Connect Stock Pi0 via bleak BLE + Verify robot_info"]
    BLE --> BLEAction{"BLE Operation"}
    BLEAction -->|"Lockstep Sync"| Lockstep["Human Confirm -> execute (explain: false) + Synced MuJoCo"]
    BLEAction -->|"Live Mirror"| Mirror["Single-Packet Pose Mirror (< 500 B)"]
    BLEAction -->|"Teach Agent"| SaveAct["save_action -> NinjaAgent ActionLibrary"]
    BLEAction -->|"Talk to Agent"| Chat["BLE chat -> NinjaAgent Reply"]
    Lockstep --> StopBtn["Emergency Stop Available Anytime"]
```

---

## 4. Product Scope and Development Priorities

| Priority | Capability Area | Scope Definition | Key Gates / Boundaries |
| :--- | :--- | :--- | :--- |
| **P0 (MVP)** | **One-Script Install & Local Web Runtime** | `install.sh` / `install.ps1` (`uv` + `venv`/`pip` fallback), Python 3.11–3.12, `mujoco==3.10.0` prebuilt wheels, FastAPI + WebSocket backend (`127.0.0.1:8765`), pre-built static React/Three.js UI (`frontend/dist/`). | Zero Node.js/npm for users; zero Xcode/CMake on Intel Mac mini. |
| **P0 (MVP)** | **3D Robot Builder & GPIO 20–27 Modal** | Primitives (`Box`, `Sphere`, `Capsule`, `Cylinder`), `MG90S 180°` & `MG90S 360°` Stator+Rotor sub-assemblies, `Move`/`Rotate`/`Scale` gizmos, `Snap To`/`Detach`, `Undo`/`Redo`, `Delete`, mandatory GPIO `20`–`27` creation modal, `MjSpec`/`MjVfs` compilation. | Rooted kinematic tree only (no closed-loop four-bar linkages in P0). |
| **P0 (MVP)** | **Real-World Physics Simulator** | Bundled Pi0 Humanoid (37 moves / 1,278 steps) & Spider (20 moves / 566 steps) + custom 1–8 servo Pi0 builds; distinct **Pose Preview** (`mj_forward`) vs **Physics Run** (`mj_step` 2 ms / 10 ms control); `mjSTATE_INTEGRATION` checkpoints; `nml.movement/1.0`. | Physics parameters labeled `estimated` until physically measured. |
| **P0 (MVP)** | **Sim-to-Real Pi0 Hardware Exporter** | Deterministic `600°/s` S/M/F compiler + verified `pi0servo` easing keys (`ease_in_cubic`, `linear`, `ease_out_cubic`, `ease_in_out_cubic`); paired `.pi0.json` + `.pi0.py` (`move_pins`, `force=True`, `check_stop()`); gated `.pi0.py` for calibrated 360° (`move_all_angles` + `sleep` + `0°`). | `.pi0.json` export blocked for `360°` velocity channels (`unsupported_control_mode`). |
| **P0 (MVP)** | **MCP `stdio` Server (3 AI Clients)** | `python -m ninja_motion_lab.cli mcp` (`lab.*` tools, Draft 2020-12 schemas, strict `stdout` hygiene) + `--setup-mcp` for **OpenAI Codex**, **Claude Code**, and **Google Antigravity**. | Local `stdio` only; AI cannot bypass human confirmation for BLE motor execution. |
| **P0 (MVP)** | **Stock Pi0 BLE Portal (`bleak`)** | GATT `00000001-...` + CRC32 chunking (`0x01`/`0x02`/`0x03`); `robot_info` pin-subset verification (`required_pins ⊆ servos.gpio_pins`); Lockstep Sequence Sync; Live Pose Mirror; `save_action`; BLE `chat`; instant `stop`. | 100% compatible with unmodified stock `NinjaRobotPi0`; never auto-resumes after BLE drop. |
| **P0 (MVP)** | **Portable `.nml.zip` Sharing** | Self-contained `.nml.zip` archive (`manifest.json`, `robot.nml.json`, `model.xml`, `movements/`, `exports/`, `assets/`, `preview.png`) with atomic writes and SHA-256 checks. | Rejects symlink traversal and arbitrary XML `<include>` tags. |
| **P1 (Enhanced)** | **Side-by-Side Run Comparison & Custom STL Import** | Rich diff overlay comparing two `result_id`s (tracking RMSE, contact impulses, tilt) and user-imported custom STL/OBJ part meshes loaded safely via `MjVfs`. | Mesh vertices capped to protect Intel UHD 630 frame rates. |
| **P1 (Enhanced)** | **Optional `NinjaRobotPi0` `dispatcher.py` Patch Proposal** | Separate, optional upstream patch enabling BLE `chat` to execute `NinjaAgent`'s `action_plan` (matching HTTP `/api/agent/chat`), delivered as an opt-in script/PR outside Ninja Motion Lab MVP. | Must not be required for MVP P0 operation. |
| **P2 (Future / Gated)** | **`NinjaRobotPi5` Export Adapter** | Target export for `NinjaRobotPi5` (`gpio12`, `gpio13`, `hat_pwm0`–`hat_pwm15`), strictly gated behind **5 mandatory gates** (see below). | Locked (`unsupported_target`) until all 5 Pi5 gates pass. |
| **P2 (Future / Gated)** | **System ID (`mujoco.sysid`), Batch Sweeps (`mujoco.batch`), & `/ide` Sync** | Physical parameter calibration (`mujoco.sysid`), multi-threaded gait robustness sweeps, native Pi0 360° velocity firmware consumer, and Ninja Robotics Education Platform (`/ide`) integration. | Requires physical lab measurement protocol and `PlatformWiki` update. |

### 4.1 Five Mandatory Gates for Future `NinjaRobotPi5` Support (P2)

**[Verified Fact]** `NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/servo.py` exposes only single-endpoint `servo.move` v1.0.0 with confirmation and a 10 s timeout; sequential calls cannot preserve Pi0's concurrent multi-servo timing. Therefore, Pi5 export remains locked until all five gates pass:
1. **Confirmed Hardware Topology & Profile:** Verified physical mapping of named Pi5 joints to `gpio12`/`gpio13`/`hat_pwm0`–`hat_pwm15`.
2. **Supported Public Grouped Consumer:** Ratified `NinjaRobotPi5` public multi-servo movement consumer honoring `safety.py` locks.
3. **Concurrent Group Timing Conformance:** Proven simultaneous start, individual hold, and max-duration step advancement within hardware tolerances.
4. **Mocked Fault & Stop Recovery:** Verified handling of disabled endpoints, motion-lock contention, 10 s timeouts, and mid-group cancellation.
5. **Authorized Physical Pi5 Validation:** Supervised physical single-joint, pose, stand, and gait trials on real Pi5 hardware.

---

## 5. Software and Hardware Requirements

### 5.1 Reference Hardware Baseline

| Host Tier | CPU & RAM | Graphics / Display | Storage & Radio | Performance Target (**Technical Assumption / Recommendation**) |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Target 1: Mac mini (Intel)** | Intel Core i5 (x86-64), **16 GB RAM** | Intel UHD Graphics 630 (Metal-backed browser WebGL) | ≥ 2 GB free SSD; built-in Bluetooth 4.0+ LE | Viewport **30–60 FPS** (DPR clamped `[1, 1.5]`); Headless **RTF ≥ 1.0**; Peak total RAM **≤ 1.5 GB** |
| **Primary Target 2: Windows / Linux PC** | Comparable x86-64 CPU (Core i5 class), **16 GB RAM** | Integrated GPU (WebGL 2.0 capable) | ≥ 2 GB free SSD; Bluetooth 4.0+ LE adapter | Viewport **30–60 FPS** (DPR clamped `[1, 1.5]`); Headless **RTF ≥ 1.0**; Peak total RAM **≤ 1.5 GB** |
| **Secondary Target: Apple Silicon Mac** | Apple M-series (`arm64`), **16 GB+ RAM** | Apple GPU (Metal-backed WebGL) | ≥ 2 GB free SSD; built-in Bluetooth 5.0+ LE | Exceeds primary baseline; identical `mujoco==3.10.0` wheel behavior |

### 5.2 OS, Python & MuJoCo `3.10.0` Wheel Verification

**[Verified Fact]** Directly verified from PyPI (`https://pypi.org/pypi/mujoco/json` and `https://pypi.org/pypi/mujoco-core/json`) and `RoboticsRepoReference/mujoco` commit `aa9a0eaef2a748cf86b2f7efc090f1393c2cfb57`:

| Platform | OS Requirement | Python Runtime | `mujoco==3.10.0` PyPI Wheel Tag | Compiler / Node.js Needed by User? |
| :--- | :--- | :--- | :--- | :--- |
| **macOS Intel (`x86_64`)** | macOS 10.16+ (Big Sur / Monterey / Ventura / Sequoia) | Python `3.11`–`3.12` (managed by `uv` or `venv`) | **`macosx_10_16_x86_64`** (~7.3 MB prebuilt wheel) | **None** (Zero Xcode CLT, zero CMake, zero Node.js) |
| **macOS Apple Silicon (`arm64`)** | macOS 11.0+ | Python `3.11`–`3.12` | **`macosx_11_0_arm64`** (prebuilt wheel) | **None** |
| **Windows (`x86-64`)** | Windows 10 / 11 (build 16299+ for WinRT BLE) | Python `3.11`–`3.12` | **`win_amd64`** (prebuilt wheel) | **None** |
| **Linux (`x86-64`)** | `manylinux_2_27` compatible (Ubuntu 20.04+, etc.) + BlueZ 5.43+ | Python `3.11`–`3.12` | **`manylinux_2_27_x86_64`** (prebuilt wheel) | **None** |

**Why `mujoco==3.10.0` + Forward-Compatibility Guards:**
- **[Verified Fact]** `mujoco==3.10.0` provides `MjSpec`, `MjVfs` (introduced in `3.8.1`), `attach` / `copy_during_attach`, `inertiafromgeom`, `<option integrator="implicitfast"/>`, `<position dampratio="1"/>` (introduced in `3.1.6`), `<velocity>`, `mj_forward`, `mj_step`, and `mjSTATE_INTEGRATION`.
- **[Verified Fact]** MuJoCo `3.16.0` / `4.0.x` added `spec.compiler.savecompiled` and `spec.compiler.savecanonical`, which do not exist in `3.10.0`. All Ninja Motion Lab `MjSpec` code must guard those attributes with `hasattr(spec.compiler, "savecompiled")` so future upgrades to `4.0.x` remain drop-in safe.
- **[Recommendation]** Always run MuJoCo **headlessly** in Python and stream compact pose snapshots (`xpos`, `xquat`, `qpos`, `time`, contacts—~1–3 KB/frame at 30–60 Hz) over local WebSocket to the React Three Fiber UI. Never stream rendered PNG/JPEG frames from Python, and never launch `mujoco.viewer` / `mujoco-studio` Web Viewer.

### 5.3 Software Stack, BLE & MCP Requirements

| Layer | Technology Choice | Purpose & Constraints |
| :--- | :--- | :--- |
| **Backend & API** | Python `3.11`–`3.12`, `FastAPI`, `uvicorn`, `websockets`, `pydantic`, `numpy` | Local-only server bound strictly to `127.0.0.1:8765` (unauthenticated LAN binding prohibited). |
| **Frontend (Pre-Built Static)** | React, TypeScript, Three.js (`@react-three/fiber`, `@react-three/drei` `TransformControls`, `zustand`) | Compiled into static `frontend/dist/` files shipped in repo/release. Clamps `dpr={[1, 1.5]}`, caps shadow maps (`512`–`1024`), avoids heavy post-processing (Bloom/SSAO) for smooth Intel UHD 630 FPS. |
| **Bluetooth LE (`bleak`)** | `bleak` (`asyncio` GATT client) | Bridges CoreBluetooth (macOS), WinRT (Windows), and BlueZ (Linux). Handles macOS UUID peripheral identifiers (since CoreBluetooth hides hardware MAC addresses). |
| **AI Agent Protocol (`mcp`)** | Official `mcp` Python SDK (`stdio` transport) | Implements JSON-RPC 2.0 newline-delimited `stdio`; routes all Python/MuJoCo logs to `stderr` so `stdout` stays 100% pure JSON-RPC. |

---

## 6. Functional Requirements

### 6.1 3D Robot Builder & Mandatory Servo Creation Modal (GPIO 20–27)

#### A. Supported Building Blocks

| Category | Module Type | Physical & MuJoCo Modeling Specifications |
| :--- | :--- | :--- |
| **Structural Primitives** | `Box`, `Sphere`, `Capsule`, `Cylinder` | User-editable dimensions (displayed in **mm**, stored internally in SI **metres**), color (`rgba`), material density or explicit mass (`kg`), and surface snap sites. |
| **Positional Servo** | `MG90S 180° Positional Servo` (`mg90s_180`) | **[Verified Fact]** Housing `22.5 × 12.0 × 28.5 mm` (+ mounting flange span `~32.5 mm`), mass `13.4 g` (`0.0134 kg`), stall torque `0.18–0.22 N·m` (`1.8–2.2 kgf·cm`), speed `~10.5 rad/s` (`0.10 s / 60°` @ 4.8 V). Modeled as **Stator** + **Rotor/Horn** sub-assembly with `hinge` joint (`[-90°, +90°]`), `<position kp="2.5" dampratio="1" forcerange="-0.18 0.18"/>`, `armature="0.001"`, and snap sites `mount_bottom`, `mount_side_L`, `mount_side_R`, `horn_mount`. |
| **Continuous Servo** | `MG90S 360° Continuous Rotation Servo` (`mg90s_360`) | Same physical `22.5 × 12.0 × 28.5 mm` Stator + Rotor/Horn geometry and `13.4 g` mass, unbounded `hinge` (`limited="false"`), `<velocity kv="0.05" forcerange="-0.18 0.18" ctrlrange="-10.5 10.5"/>`, `armature="0.001"`, and identical 4 snap sites. |

#### B. Interactive 3D Editing Tools

- **`Move` / `Rotate` / `Scale`:** Interactive Three.js `TransformControls` gizmos in the 3D viewport (local/world toggle, optional grid/angle snapping) synchronized bidirectionally with a numeric **mm / deg** Inspector panel.
- **`Snap To` & `Detach`:** Magnetic site-to-site snapping (`mount_bottom`, `mount_side_L`, `mount_side_R`, `horn_mount`, and primitive face sites) with live ghost preview. `Detach` unlinks a child assembly back to world space or another parent without deleting it.
- **`Undo` / `Redo` & `Delete`:** Full command-history stack (`zustand`) covering add, transform, snap, detach, pin/calibration edits, and delete.
- **Local Save / Open:** Saves canonical `robot.nml.json` and compiles MJCF (`model.xml`) cleanly offline.

#### C. User-Mandated Servo Creation Workflow (GPIO 20–27)

**[Recommendation — User-Mandated Workflow]** Every time a user clicks to add or create either `MG90S 180°` or `MG90S 360°`, the UI **must** display the **Servo Creation Modal** before finalizing placement:

1. **Pi0 Servo GPIO Pin Selector (Required, Strict Allowlist):**  
   User must pick one unassigned **BCM GPIO Pin** from the exact `NinjaRobotPi0` servo allowlist:

| BCM GPIO | Physical 40-Pin Header | Default Pi0 Humanoid Role | Default Pi0 Spider Role | Duplicate Rule |
| :---: | :---: | :--- | :--- | :--- |
| **`20`** | Pin `38` | Left Hip (`YL`) | Rear-Left Leg (`L1`) | Locked/disabled once assigned in current robot |
| **`21`** | Pin `40` | Right Hip (`YR`) | Rear-Left Foot (`F1`) | Locked/disabled once assigned in current robot |
| **`22`** | Pin `15` | Left Foot (`RL`) | Rear-Right Foot (`F2`) | Locked/disabled once assigned in current robot |
| **`23`** | Pin `16` | Right Foot (`RR`) | Rear-Right Leg (`L2`) | Locked/disabled once assigned in current robot |
| **`24`** | Pin `18` | Left Shoulder | Front-Left Foot (`F0`) | Locked/disabled once assigned in current robot |
| **`25`** | Pin `22` | Right Shoulder | Front-Left Leg (`L0`) | Locked/disabled once assigned in current robot |
| **`26`** | Pin `37` | Left Arm (`LA`) | Front-Right Foot (`F3`) | Locked/disabled once assigned in current robot |
| **`27`** | Pin `13` | Right Arm (`RA`) | Front-Right Leg (`L3`) | Locked/disabled once assigned in current robot |

   *(Note: Physical 40-pin header numbers `38, 40, 15, 16, 18, 22, 37, 13` are verified in `NinjaRobotPi0/DevelopmentPlanDoc/HumanoidBuildinMovements.md:104-111`.)*

2. **Identity & Mounting Configuration (Required):**  
   - **Joint Name / ID** (e.g., `left_wheel`, `hip_left`; auto-suggested, unique within robot).  
   - **Mounting Sign:** `+1` or `-1` (aligns positive logical degrees/velocity with right-hand-rule hinge rotation).

3. **Pre-Filled Editable Calibration Defaults:**  
   - **For `MG90S 180°`:** `angle_range_deg: [-90, 90]`, `pulse_min_us: 500`, `pulse_center_us: 1500`, `pulse_max_us: 2500`, `speed_percent: 80`.  
   - **For `MG90S 360°`:** `stop_pulse_us: 1500`, `pulse_min_us: 500`, `pulse_max_us: 2500`, `max_rad_s: 10.5`, `spin_polarity: +1 / -1`.

#### D. Procedural `MjSpec` + `MjVfs` Compilation

- Enforces a **rooted kinematic tree** (rejects cycles, disconnected floating bodies, non-positive sizes, duplicate joint names, or duplicate GPIO pins).
- Instantiates a single reusable MG90S `MjSpec` template and attaches copies via `child.copy_during_attach = True` and `parent.attach(...)` (**Verified Fact**: required because default `attach` moves rather than copies).
- Loads STL/OBJ meshes strictly via in-memory `mujoco.MjVfs()` (never raw XML `<include>` disk traversal) and computes analytical parallel-axis inertia tensors (`inertiafromgeom` set to `AUTO` with explicit `0.0134 kg` mass on servo stators).

---

### 6.2 Real-World Movement Simulator & Generator

#### A. Bundled Presets & Custom Topology Support

- **Bundled Presets ([Verified Fact]):**
  - **`NinjaRobotPi0` Humanoid:** **37 built-in sequences / 1,278 steps** from `humanoid_defaults.json`, paired with `NinjaV5` torso (`Bottom`, `Middle`, `Top`, `LED`) and `Satsuke` limbs (`Arm_Left`, `Feet_Right`, `Legs`, `SeovoHolder_Left`, `Shoulder_Left`, mirrored for right/left pairs).
  - **`NinjaRobotPi0` Spider:** **20 built-in sequences / 566 steps** from `spider_defaults.json`, paired with `NinjaV5` torso and `Spider` parts (`BodyServo_Pin`, `Feet_02`, `LegHolder`, `Legs_01`).
- **Extensible Custom `NinjaRobotPi0` Topologies ([Verified Fact]):**
  - `NinjaRobotPi0/ninja_core/src/ninja_core/hal.py:173-193` and `api_wrappers.py:334-403` dynamically support **any subset of BCM GPIO `20`–`27`** (1 to 8 servos) via `robot.servos.move_pins(...)`, whereas legacy `robot.servo[i].move()` and `robot.servos.center()` hardcode 8 servos (`[None]*8`).
  - Ninja Motion Lab therefore supports any custom 1–8 servo robot built on GPIO `20`–`27` and **always generates `move_pins(...)`** for custom exports.

#### B. Pose Preview vs. Physics Run

| Mode | MuJoCo API | Behavior & Purpose | Prohibited Actions |
| :--- | :--- | :--- | :--- |
| **Pose Preview** | `mujoco.mj_forward(model, data)` | Evaluates forward kinematics, joint transforms, and initial contact penetration **without advancing time** (`qvel` and `time` stay frozen). Used for instant slider/keyframe inspection in Builder and Timeline. | Never grants `simulation_tested` evidence. |
| **Physics Run** | `mujoco.mj_step(model, data)` | Runs full dynamics at **2 ms physics timestep (500 Hz)** and **10 ms control cadence (100 Hz, matching `pi0servo`'s `STEP_INTERVAL = 0.01 s`)** using `<option integrator="implicitfast"/>`, `armature`, passive `damping`, `dampratio="1"`, and `forcerange`. | Prohibits direct `qpos` teleportation mid-run; enforces caps (≤ 600 s sim time, ≤ 300 s wall time, ≤ 100 MB logs). |

- **Deterministic Checkpoints:** Uses `mjSTATE_INTEGRATION` (`mj_stateSize`, `mj_getState`, `mj_setState`, plus `mj_forward`) so pause/reset/replay runs produce identical trajectories within **≤ 10⁻⁶ rad**.
- **Diagnostics Captured:** Commanded vs. actual joint angles (`qpos`), RMSE and peak tracking error, torque saturation (`qfrc_actuator` hitting `forcerange`), foot/body ground contacts, base orientation/tilt, and fall detection.

#### C. Canonical Movement Schema (`nml.movement/1.0`) & Deterministic Translation

- **Canonical `nml.movement/1.0`:** Stores nonnegative integer milliseconds (`ms`), angles in finite radians (`rad`) for `position` segments, angular velocity (`rad/s`) + duration (`ms`) for `velocity` segments (`360°` servos), explicit `profile_ref` (with SHA-256), complete `initial_pose`, and the **Four-Tier Evidence** object (`contract_checked`, `simulation_tested`, `physically_validated`, `deployed`).
- **Deterministic Pi0 Timing Formula ([Verified Fact]):** From `pi0servo/motion/calculator.py:8-45`:
  - `velocity_deg_s = 600.0 × (speed_percent / 100.0) × mode_factor` where `mode_factor` is `{"F": 1.0, "M": 0.75, "S": 0.5}`.
  - `T_i = |θ_target - θ_start| / velocity_deg_s`. All servos in a step start together, hold once finished, and the step completes at `max_i(T_i)`.
  - Cumulative step boundaries are summed in exact floating point and rounded once via `floor(ms + 0.5)` (≤ 0.5 ms boundary drift; inverse angle round-trip ≤ 10⁻⁶ rad).

#### D. Sim-to-Real Hardware Export (`.pi0.json` + `.pi0.py`)

- **180° Positional Robots:** Generates a synchronized pair from the same validated schedule:
  1. **`<name>.pi0.json`:** Native `builtin_movements.py` format (`moves`, `speed`, optional `per_servo_speeds`, zero extraneous fields).
  2. **`<name>.pi0.py`:** Executable `SafeExecutor` script calling `robot.servos.move_pins(...)` with `force=True`, `check_stop()`, and **verified `pi0servo` easing keys** (`"ease_in_out_cubic"` for 1-step sequences; `"ease_in_cubic"` → `"linear"` → `"ease_out_cubic"` for multi-step sequences).
- **360° Continuous-Rotation Robots:**
  - **`.pi0.json` Export:** **Blocked** with `unsupported_control_mode` (because `builtin_movements.py` has no velocity/duration schema).
  - **`.pi0.py` Export (Gated):** Allowed when the 360° servo has verified calibration (`stop_pulse_us`, `max_rad_s`) and explicit user confirmation; generates `robot.servos.move_all_angles(...)` + `sleep(duration)` + `0.0°` stop commands (`api_wrappers.py:434`).

---

### 6.3 AI Tool Integration (MCP)

#### A. Local `stdio` Server & Stream Hygiene

- Launched via `python -m ninja_motion_lab.cli mcp`.
- Uses **JSON-RPC 2.0 over `stdio`** (`\n`-delimited). **Zero non-protocol output is ever written to `stdout`**—all application logs, uvicorn/MuJoCo notices, and stack traces go strictly to `stderr` or log files.
- Every tool validates inputs with strict Draft 2020-12 JSON Schemas (`additionalProperties: false`), returns machine-readable `structuredContent`, and flags domain/validation errors with `isError: true` so AI agents can self-correct autonomously.

#### B. Auto-Configuration (`./run.sh --setup-mcp` / `run.ps1 --setup-mcp`)

| AI Coding Tool | Canonical Config File | Verified Format Generated by `--setup-mcp` |
| :--- | :--- | :--- |
| **OpenAI Codex** | `.codex/config.toml` | `[mcp_servers.ninja_motion_lab]` with absolute `.venv/bin/python` (or Windows `.venv\Scripts\python.exe`), `args = ["-m", "ninja_motion_lab.cli", "mcp"]`, `startup_timeout_sec = 10`, `tool_timeout_sec = 120`. |
| **Claude Code** | `.mcp.json` | `{"mcpServers": {"ninja-motion-lab": {"command": "...", "args": ["-m", "ninja_motion_lab.cli", "mcp"]}}}` |
| **Google Antigravity** | `.agents/mcp_config.json` | `{"mcpServers": {"ninja-motion-lab": {"command": "...", "args": ["-m", "ninja_motion_lab.cli", "mcp"]}}}` |

#### C. Complete `lab.*` MCP Tool Surface

| Tool Group | Tool Names | Key Capabilities & Safety Bounds |
| :--- | :--- | :--- |
| **Builder & Profiles** | `lab.list_profiles`, `lab.list_modules`, `lab.save_assembly_revision`, `lab.validate_assembly`, `lab.compile_robot` | Inspect presets/modules, author/modify custom `robot.nml.json` assemblies (enforcing unique GPIO `20`–`27` pins), validate trees, compile `MjSpec`/`MjVfs`. |
| **Movements & Simulation** | `lab.configure_simulation`, `lab.import_movement`, `lab.save_movement_revision`, `lab.validate_movement`, `lab.run_simulation`, `lab.get_job`, `lab.cancel_job` | Import Pi0 packs, author `nml.movement/1.0` trajectories, run bounded headless MuJoCo simulations (`nml.job/1.0`), poll or cancel jobs. |
| **Results & Export** | `lab.get_result`, `lab.compare_results`, `lab.export_movement` | Inspect tracking RMSE, contacts, saturation, and paginated traces; diff two runs; generate `.pi0.json`, `.pi0.py`, or `.nml.zip`. |
| **Human-Confirmed BLE Staging** | `lab.get_device_status`, `lab.prepare_physical_test`, `lab.get_physical_test`, `lab.stop_physical_test`, `lab.stage_save_action`, `lab.send_agent_chat` | Query connected Pi0 `robot_info`, stage a movement or `save_action` for **explicit human click** (`Run on Robot` / `Save to Agent`) in the UI, send read-only `chat` to `NinjaAgent`, and trigger immediate `stop`. **AI tools can never bypass human confirmation to move physical motors.** |

---

### 6.4 Bluetooth Connection & `NinjaAgent` Bridge (`bleak`)

#### A. Stock `NinjaRobotPi0` GATT & Framing Contract (**Verified Fact**)

Ninja Motion Lab communicates with unmodified stock `NinjaRobotPi0` robots using `bleak` across macOS (CoreBluetooth), Windows (WinRT), and Linux (BlueZ):
- **GATT Service UUID:** `00000001-710e-4a5b-8d75-3e5b444bc3cf` (default name `"NinjaRobot"`, max 29 UTF-8 bytes).
- **Characteristics:**
  - `CHAR_COMMAND_UUID` (`00000002-710e-4a5b-8d75-3e5b444bc3cf`) — `Write | WriteWithoutResponse`
  - `CHAR_RESPONSE_UUID` (`00000003-710e-4a5b-8d75-3e5b444bc3cf`) — `Read | Notify`
  - `CHAR_STATUS_UUID` (`00000004-710e-4a5b-8d75-3e5b444bc3cf`) — `Read | Notify`
- **Framing & Chunking (`NinjaRobotPi0/ninja_ble/src/ninja_ble/chunking.py`):**
  - **Single-Packet Mode:** Payloads ≤ 500 bytes not starting with `0x01`/`0x02`/`0x03` are sent directly as raw UTF-8 JSON (used for low-latency Live Pose Mirror, `stop`, and short `chat`).
  - **CRC32 Chunked Mode:** Payloads > 500 bytes use `HEADER (0x01)` (`15 B`, `<BIHII`), `DATA (0x02)` (`500 B` inbound chunks), `EOF (0x03)` (`7 B`), IEEE CRC32 verification, `30.0 s` transfer timeout, and `160 B` outbound notification reassembly.

#### B. Hardware Verification & Custom Pin Compatibility

- On connect, Ninja Motion Lab sends `{"type": "robot_info"}` and receives active `servos.gpio_pins`, `servos.calibration`, `buzzer`, `display`, and `robot_type` (stripped of secret keys).
- **Custom Pin Subset Rule ([Recommendation]):** Unlike Education Platform's `profiles.js:37-38` (which hardcodes 4 pins for tire and 8 pins for humanoid/spider), Ninja Motion Lab validates **`required_pins ⊆ robot_info.hardware_configuration.servos.gpio_pins`** and checks **zero collision** with `buzzer` or `display` pins—allowing any custom 1–8 servo robot on GPIO `20`–`27` to run on physical Pi0 hardware!

#### C. Four Supported BLE Workflows

1. **Lockstep Sequence Sync (Primary Physical Run):**  
   - Human reviews initial pose and clicks `Run on Robot`.
   - Backend transmits the generated `SafeExecutor` Python script via `{"type": "execute", "code": "...", "explain": false}` (skipping background LLM explanation overhead).
   - The moment Pi0 emits `execution_status: "started"`, the local MuJoCo simulation starts playback using the identical deterministic S/M/F schedule so the on-screen 3D robot moves in lockstep with the physical robot.
   - Clicking `Stop` sends `{"type": "stop"}` immediately and halts both MuJoCo and Pi0.
2. **Live Keyframe / Pose Mirror:**  
   - In Pose Mirror mode, clicking a keyframe or adjusting a joint slider sends a compact `< 500 B` single-packet `execute` (`move_pins`, `explain: false`) or `hal` (`{"type":"hal","command":"execute","payload":{"servos":"M_20:30/21:-30"}}`) command so the physical robot mirrors individual poses interactively without attempting unstable 100 Hz BLE streaming.
3. **`save_action` (Teach `NinjaAgent` New Movements):**  
   - Sends `{"type": "save_action", ...}` with human confirmation to persist a simulated movement into Pi0's `ActionLibrary` and trigger `self.agent.refresh_capabilities()`.
   - Verifies persistence deterministically via `get_command_response` on `CHAR_STATUS_UUID` (`0004`) and marks `deployed: true` on success.
4. **BLE `chat` with `NinjaAgent` (and Verified Stock Limitation):**  
   - **[Verified Fact]** In stock `NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py:202-260`, `_handle_chat_command` calls `agent.process_command(user_text)` and broadcasts `chat_response`, **but never invokes `execute_action_plan(state, result["action_plan"])`** (unlike HTTP `web_server.py:818-824`).
   - **MVP Behavior:** The Bluetooth tab provides a `NinjaAgent` Chat panel over BLE `type: "chat"`, accompanied by a clear UI notice: *"Connected to stock NinjaRobotPi0: NinjaAgent replies over Bluetooth, while physical movement execution uses Lockstep Run / Live Mirror / Save Action."*
   - **Optional Non-Invasive Pi0 Enhancement Note:** Documented in [NinjaMotionLab_Implemetation_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/NinjaMotionLab_Implemetation_261124.md) as a small optional opt-in patch to `dispatcher.py` for users who wish to enable physical `action_plan` execution from BLE `chat`.

```mermaid
sequenceDiagram
    actor Human as User (Browser UI)
    participant NML as Ninja Motion Lab Backend
    participant Sim as MuJoCo 3.10.0 Playback
    participant Pi0 as Stock NinjaRobotPi0 (bleak BLE)

    Human->>NML: Click "Connect" -> Select NinjaRobot
    NML->>Pi0: Write {"type":"robot_info"} (CHAR_COMMAND 0002)
    Pi0-->>NML: Notify robot_info (gpio_pins, buzzer, display)
    NML->>NML: Verify required_pins subset & zero pin collisions
    Human->>NML: Confirm Initial Pose & Click "Run on Robot"
    NML->>Pi0: Chunked transfer {"type":"execute", "explain":false, "code":...}
    Pi0-->>NML: ACK chunks + execution_status "started"
    par Lockstep Physical & Virtual Execution
        NML->>Sim: Start deterministic trajectory playback
        Pi0->>Pi0: SafeExecutor runs robot.servos.move_pins(...)
    end
    Human->>NML: Optional "Stop" Click
    NML->>Pi0: Write {"type":"stop"} (Single-packet <= 500 B)
    NML->>Sim: Pause / Halt playback immediately
    Pi0-->>NML: execution_status "stopped" (or "Link Lost" if disconnected)
```

---

### 6.5 Portable Installation & `.nml.zip` Sharing

- **One-Script Installation & Launchers:**
  - `install.sh` (macOS Intel `x86_64`, macOS `arm64`, Linux `x86_64`) and `install.ps1` (Windows `x86-64`):
    1. Detect or install `uv` (fast standalone Python package manager that provisions Python `3.12` if missing), with graceful fallback to system `python3 -m venv` + `pip`.
    2. Install pinned Python dependencies including `mujoco==3.10.0` (prebuilt wheel on every target platform), `fastapi`, `uvicorn`, `websockets`, `bleak`, `mcp`, `pydantic`, `numpy`.
    3. Verify `python -c "import mujoco; assert mujoco.__version__ == '3.10.0'"`.
    4. Generate `./run.sh` / `run.ps1` (starts FastAPI on `127.0.0.1:8765`, auto-opens browser; supports `--setup-mcp` and `mcp` mode).
  - **Pre-Built Frontend:** `frontend/dist/` is bundled directly in the distribution so end users never install Node.js, npm, or frontend build toolchains.
- **Shareable `.nml.zip` Package Format:**
  - Single drag-and-drop ZIP archive (`<robot_name>.nml.zip`) containing:
    - `manifest.json` — `schema_version`, `app_version`, `name`, `author`, `created_at`, SHA-256 checksums, Four-Tier Evidence summary.
    - `robot.nml.json` — Lossless Builder assembly graph (primitives, `MG90S` `180°`/`360°` configs, GPIO `20`–`27` pins, calibration, snap hierarchy).
    - `model.xml` — Generated MJCF XML (also openable in external MuJoCo tooling).
    - `movements/*.movement.json` — Standardized `nml.movement/1.0` trajectories.
    - `exports/*.pi0.json` & `exports/*.pi0.py` — Validated hardware export artifacts (when applicable).
    - `assets/` — Optional custom STL/OBJ meshes (loaded into `MjVfs` in memory; path traversal blocked).
    - `preview.png` — Auto-captured Three.js viewport thumbnail.
  - All writes use temp-file + atomic rename (`os.replace`) so crashes never corrupt existing bundles.

---

## 7. User Experience and UI Design

### 7.1 Workspace Layout

The browser workspace (`http://127.0.0.1:8765`) stays cleanly organized around a persistent **Mode Switcher (`Build` | `Simulate` | `Bluetooth`)**, **4-Tier Evidence Badge Strip**, and **3D Viewport**:

```text
+---------------------------------------------------------------------------------------------------+
| NINJA MOTION LAB   [Build]  [Simulate]  [Bluetooth]   Project: My_Bot.nml.zip  [Save] [Export v]  |
| Evidence: [Contract: OK]  [Sim: Tested]  [Physical: Unvalidated]  [Deployed: No]   (!) Estimated  |
+----------------------+---------------------------------------------------+------------------------+
| COMPONENT PALETTE /  |                                                   | INSPECTOR / GPIO MAP   |
| HIERARCHY TREE       |                                                   |                        |
|                      |              3D THREE.JS VIEWPORT                 | Selected: hip_left     |
| + Add Part:          |      (DPR clamped [1, 1.5], 60 FPS target)        | Type: MG90S 180 deg    |
|  [Box] [Sphere]      |                                                   | BCM GPIO: 20 (Pin 38)  |
|  [Capsule] [Cyl]     |         [Move] [Rotate] [Scale] [Snap To]         | Sign: +1  Speed: 80%   |
| + Add Servo (Modal): |         [Detach] [Undo] [Redo] [Delete]           | Pos (mm): 0, 22, 45    |
|  [MG90S 180 deg]     |                                                   | Rot (deg): 0, 0, 0     |
|  [MG90S 360 deg]     |                                                   |                        |
|                      |                                                   | GPIO 20-27 Allocation: |
| Robot Tree:          |                                                   | [20:hip_L] [21:hip_R]  |
|  v base_box          |                                                   | [22:free ] [23:free ]  |
|    > hip_left (G20)  |                                                   | [24:free ] [25:free ]  |
|    > hip_right (G21) |                                                   | [26:free ] [27:free ]  |
+----------------------+---------------------------------------------------+------------------------+
| TIMELINE / DIAGNOSTICS / BLE LOG DRAWER                                                           |
| [Pose Preview (mj_forward)]  [Physics Run (mj_step)]  |  [Play] [Pause] [Step] [Reset] [STOP]    |
| Tracks: hip_left (G20)  0ms -----(ease_in_cubic)----> 250ms -----(ease_out_cubic)----> 500ms      |
+---------------------------------------------------------------------------------------------------+
```

### 7.2 Mandatory Servo Creation Modal Wireframe (GPIO 20–27)

```text
+-----------------------------------------------------------------------+
| ADD SERVO MODULE — NinjaRobotPi0 Hardware Assignment               [X]|
+-----------------------------------------------------------------------+
| Servo Model:  (*) MG90S 180 deg (Positional)  ( ) MG90S 360 deg (Cont)|
|                                                                       |
| 1. Select NinjaRobotPi0 Servo GPIO Pin (Strict Allowlist 20-27):      |
|    +------------+------------+------------+------------+              |
|    | [x] GPIO 20| [ ] GPIO 21| [ ] GPIO 22| [ ] GPIO 23|              |
|    | Header #38 | Header #40 | Header #15 | Header #16 |              |
|    | (In Use)   | Available  | Available  | Available  |              |
|    +------------+------------+------------+------------+              |
|    | [ ] GPIO 24| [ ] GPIO 25| [ ] GPIO 26| [ ] GPIO 27|              |
|    | Header #18 | Header #22 | Header #37 | Header #13 |              |
|    | Available  | Available  | Available  | Available  |              |
|    +------------+------------+------------+------------+              |
|                                                                       |
| 2. Identity & Mounting:                                               |
|    Joint Name / ID: [ hip_right          ]   Mounting Sign: [+1 v]    |
|                                                                       |
| 3. Calibration (Pre-filled — Editable):                               |
|    Angle Range (deg): [ -90 ] to [ +90 ]     Speed (%): [ 80 ]        |
|    PWM Pulse (us):    Min [ 500 ]  Center [ 1500 ]  Max [ 2500 ]      |
|    (For 360 deg: Stop Pulse [1500] us, Max Speed [10.5] rad/s, +/-)   |
|                                                                       |
|                                       [ Cancel ]   [ Create Servo ]   |
+-----------------------------------------------------------------------+
```

### 7.3 Mode Walkthroughs & Keyboard Shortcuts

- **Build Mode:** Add primitives or servos (triggering the GPIO `20`–`27` modal), transform via gizmos or numeric mm/deg inputs, magnetically snap to `mount_*` / `horn_mount` sites, and validate tree/inertia live.
- **Simulate Mode:** Switch between **Pose Preview** (`mj_forward` instant pose inspection) and **Physics Run** (`mj_step` gravity/contact validation), scrub keyframes, inspect target-vs-observed angle plots and torque saturation tables, and export `.pi0.json` / `.pi0.py` / `.nml.zip`.
- **Bluetooth Mode:** Scan via `bleak`, inspect `robot_info` pin compatibility table, run **Lockstep Sequence Sync** (with human initial-pose confirmation and red `STOP` button), toggle **Live Pose Mirror**, push movements via **`save_action`**, or converse in the **`NinjaAgent` Chat** drawer.

| Shortcut | Action | Context |
| :--- | :--- | :--- |
| `W` / `E` / `R` | Switch `Move` / `Rotate` / `Scale` gizmo | Build Mode |
| `S` / `D` | Toggle `Snap To` mode / `Detach` selected child | Build Mode |
| `Cmd/Ctrl + Z` / `Shift + Z` | `Undo` / `Redo` command stack | Build & Timeline |
| `Delete` / `Backspace` | Delete selected part or keyframe | Build & Timeline |
| `Space` | Toggle `Play` / `Pause` simulation | Simulate Mode |
| `Esc` (or `Ctrl + .`) | Dispatch immediate BLE `Stop` command | Bluetooth Mode (Always active when connected) |

### 7.4 Accessibility & Error / Safety States

- **WCAG 2.2 AA Compliance:** Full keyboard tab order across Inspector, GPIO `20`–`27` pin grid, Timeline, and BLE controls; non-color-only badges (icons + text labels); tabular alternatives for every 3D diagnostic and chart.
- **Safety & Error State Guarantees:**
  - **Duplicate Pin / Invalid Tree:** Blocks creation/compilation inline and highlights the offending part in both the Tree and 3D canvas.
  - **BLE Pin Collision (`buzzer`/`display` or missing GPIO):** Disables `Run on Robot` and displays the exact conflicting pin numbers from `robot_info`.
  - **BLE Link Lost Mid-Run:** Immediately transitions status to **`Unknown — Link Lost`**, displays manual power-off instructions, and **prohibits silent auto-resume** upon reconnect.

---

## 8. Appendix: Content and Data Sources for Further Reading

All claims in this PRD trace directly to the verified repository files, commits, Librarian wiki snapshots, and official web references below:

### 8.1 Local Repository Sources (Strictly Read-Only Reference)

| Domain / Commit | Inspected Files (Clickable Links) | Verified Content |
| :--- | :--- | :--- |
| **MuJoCo Engine** (`aa9a0eaef2a748cf86b2f7efc090f1393c2cfb57`) | [CMakeLists.txt](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/CMakeLists.txt), [python.rst](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/python.rst), [XMLreference.rst](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/XMLreference.rst), [mujoco.h](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/include/mujoco/mujoco.h), [mjtype.h](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/include/mujoco/mjtype.h), [specs.cc](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/python/mujoco/specs.cc), [vfs_test.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/python/mujoco/vfs_test.py) | `MjSpec`, `MjVfs`, `copy_during_attach`, `mj_forward` vs `mj_step`, `mjSTATE_INTEGRATION`, `implicitfast`, `<position dampratio="1">`, `<velocity>`, `savecompiled`/`savecanonical` (3.16.0+) guards |
| **NinjaRobotPi0 Core & Movement Data** (`752691160f33cde4f2dd6569e3503975a1e6a911`) | [builtin_movements.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/builtin_movements.py), [movement_controller.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/movement_controller.py), [dispatcher.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py), [hal.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/hal.py), [safe_executor.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/safe_executor.py), [api_wrappers.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/api_wrappers.py), [config.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/config.py), [web_server.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/web_server.py), [humanoid_defaults.json](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/data/humanoid_defaults.json), [spider_defaults.json](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/data/spider_defaults.json) | 37 humanoid / 20 spider sequences, `move_pins(...)` custom pin support, `dispatcher.py:202-260` BLE `chat` gap vs `web_server.py:818-824`, `save_action`, `hal`, `stop` |
| **NinjaRobotPi0 BLE, Driver & CAD** (`752691160f33cde4f2dd6569e3503975a1e6a911`) | [service.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_ble/src/ninja_ble/service.py), [chunking.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_ble/src/ninja_ble/chunking.py), [servo.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/core/servo.py), [multi_servos.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/core/multi_servos.py), [calculator.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py), [easing.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/motion/easing.py), [HumanoidBuildinMovements.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/DevelopmentPlanDoc/HumanoidBuildinMovements.md), [SpiderBuildinMovements.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/DevelopmentPlanDoc/SpiderBuildinMovements.md), [3Dmodels/](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/3Dmodels) | GATT UUIDs, 500B/160B CRC32 chunking (`0x01`/`0x02`/`0x03`), `600°/s` S/M/F timing, exact `EASING_FUNCTIONS` keys, GPIO `20`–`27` to 40-pin header mapping, `NinjaV5`/`Satsuke`/`Spider` STLs |
| **NinjaRoboticPlatform** (`796b64bb6a0d629cfbff1e5d06d0bf9e6e79edc3`) | [BluetoothService.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/BluetoothService.js), [constants.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/constants.js), [chunker.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/chunker.js), [protocol.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/protocol.js), [profiles.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/simulator/profiles.js) | Web Bluetooth reference contract and 4/8-pin profile rule that Ninja Motion Lab generalizes to any GPIO `20`–`27` subset |
| **NinjaRobotPi5** (`a4260c896f62bea649b6fe27a8ecc02437564739`) | [servo.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/servo.py), [config.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/config.py) | Single-endpoint `servo.move` v1.0.0 and `gpio12`/`gpio13`/`hat_pwm0`–`15` P2 capability gates |
| **Workspace MCP Configs** | [.codex/config.toml](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/.codex/config.toml), [.mcp.json](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotWiki_Librarian/.mcp.json), [.agents/mcp_config.json](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/.agents/mcp_config.json) | Verified configuration schemas for OpenAI Codex, Claude Code, and Google Antigravity |
| **Companion Implementation Guide** | [NinjaMotionLab_Implemetation_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/NinjaMotionLab_Implemetation_261124.md) | Detailed file structure, 5-phase engineering plan with linting/validation gates, and runnable reference code |

### 8.2 Librarian Wiki Citations (`NinjaRobotWiki_Librarian`)

*(All retrieved snapshots carry `status: draft`, `trust: unverified`, `stale: false` and were cross-checked against governing source code.)*
- `[ninjarobot-pi0:concepts/motion-system-and-easing]` — Velocity-based servo control, `pi0servo` integration, multi-step cubic easing
- `[ninjarobot-pi0:concepts/humanoid-otto-waypoint-library]` — Humanoid built-in movement library and native catalog reconciliation
- `[ninjarobot-pi0:concepts/spider-otto-waypoint-library]` — Spider OTTO waypoint library and native movement integration
- `[ninjarobot-pi0:concepts/dual-connectivity-and-protocols]` — Dual Wi-Fi/WebSocket and zero-config BLE connectivity into `CommandDispatcher`
- `[ninjarobot-pi0:references/api-and-cli-reference]` — Pi0 CLI entrypoints and additive workflows
- `[ninjarobotics-platform:concepts/ble-robot-communication]` — Web Bluetooth GATT client-server model for execution, telemetry, stop, and `save_action`
- `[ninjarobotics-platform:concepts/robot-simulation]` — Browser kinematic preview scope vs. full rigid-body physics
- `[ninjarobot-pi5:concepts/architecture]` — Pi5 `Agent -> IDE -> driver` ownership boundary (P2 reference)

### 8.3 Official Web & Package References

- **MuJoCo Official Documentation:** `https://mujoco.readthedocs.io/en/stable/python.html` (Python Bindings & `MjSpec` / `MjVfs` Model Editing) and `https://mujoco.readthedocs.io/en/stable/XMLreference.html` (Actuators & Integrators)
- **MuJoCo PyPI & GitHub Releases:** `https://pypi.org/pypi/mujoco/json`, `https://pypi.org/pypi/mujoco-core/json`, and `https://github.com/google-deepmind/mujoco/releases`
- **Model Context Protocol (MCP) Specification:** `https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#stdio` (`stdio` JSON-RPC 2.0 hygiene & tool schemas)
- **Bleak Cross-Platform BLE Documentation:** `https://bleak.readthedocs.io/`
- **React Three Fiber & Drei (`TransformControls`):** `https://r3f.docs.pmnd.rs/` and `https://drei.docs.pmnd.rs/`
