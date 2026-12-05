# Ninja Motion Lab: Validated MuJoCo Evaluation Report and Product Requirements Document

This report delivers the validated and refined MuJoCo Evaluation Report (`MoJuCoEvaluationReport.md`) and Product Requirements Document (`NinjaMotionLab_PRD.md`) for Ninja Motion Lab, a local 3D robot movement simulation and authoring application built on the MuJoCo (Multi-Joint dynamics with Contact) physics engine. By cross-examining your initial evaluation (`MoJoKoEvaluationReport_261117.md`) and product requirements (`NinjaMotionLab_PRD_261117.md`) against the official MuJoCo 4.0.0 and 4.0.1 release distributions, the Model Context Protocol (MCP) 2026-07-28 specification, and the inspected `NinjaRobotPi0`, `NinjaRoboticPlatform` (Education Platform), and `NinjaRobotPi5` codebases, this package reconciles every scope mismatch and establishes a unified engineering baseline.

Across the two original documents, the primary structural gap was chronological drift: the Product Requirements Document (PRD) was updated to mandate an Intel Core i5 Mac mini (16 GB RAM) and comparable x86-64 PC baseline, a Visual Robot Builder supporting both 180° positional and 360° continuous-rotation servos, and a Bluetooth Low Energy (BLE) Portal with paired JSON and Python exports, whereas the Evaluation Report still reflected an earlier Apple Silicon-first, headless/export-only prototype scope. In the refined documents below, both artifacts are fully synchronized and upgraded with five critical technical validations:

- **Intel macOS Python Packaging Resolution:** While MuJoCo 4.0.1 ships a universal native macOS archive (`.dmg`), its published PyPI wheel for `mujoco-core==4.0.1` targets `macosx_11_0_arm64`. Running `pip install mujoco` on an Intel (`x86_64`) Mac mini triggers a source build that fails unless the universal framework is mounted and linked via `MUJOCO_PATH` and `MUJOCO_PLUGIN_PATH`. Phase A now explicitly gates on packaging a pre-compiled `x86_64` wheel or bundled framework for Intel macOS alongside Windows/Linux `x86_64` wheels.
- **MuJoCo 4.0.1 Engine and Actuator Mechanics:** The 4.0.0 package split (`mujoco-core`, `mujoco-studio`, and top-level `mujoco`) and 4.0.1 sparse Cholesky factorization fix (#3767) are verified. Furthermore, because clamping servo torque via `forcerange` eliminates velocity-dependent implicit damping during actuator saturation, both documents now mandate passive joint damping and reflected rotor armature alongside `dampratio="1"` and the `implicitfast` integrator. For 360° continuous-rotation servos, the evaluation contrasts pure `<velocity>` actuators against `<intvelocity>` (integrated-velocity) actuators with `actrange` clamping.
- **Procedural Model Compilation (`MjSpec` and `MjVfs`):** The Visual Robot Builder is anchored directly to MuJoCo's native `MjSpec` procedural editing API and `MjVfs` virtual memory filesystem, utilizing the new MuJoCo 4.0 compiler flags `savecompiled="false"` and `savecanonical="false"` to preserve user-authored frames and degree/radian conventions without disk clutter.
- **Native Desktop BLE Architecture (`bleak`):** Because the Education Platform's CodeIDE relies on browser-only Web Bluetooth (`navigator.bluetooth`), the native Python application architecture now specifies `bleak` (Bluetooth Low Energy platform Agnostic Klient) to bridge OS-native BLE stacks—CoreBluetooth on macOS, WinRT on Windows, and BlueZ on Linux—while preserving the exact CodeIDE chunking and `SafeExecutor` JSON envelope.
- **MCP 2026-07-28 Protocol Precision:** The AI agent tool surface is aligned with the 2026-07-28 MCP specification, enforcing newline-delimited JSON-RPC over `stdio`, strict `stdout` isolation, Draft 2020-12 `inputSchema` and `outputSchema` validation, `structuredContent` payloads, and `isError: true` self-correction feedback.

---

# Document 1: Validated MuJoCo Evaluation Report (`MoJuCoEvaluationReport.md`)

## Executive Summary and Adoption Recommendation

**Date:** 17 November 2026 · **Document Status:** Validated Technical Evaluation and Adoption Recommendation

**Recommendation:** Adopt MuJoCo 4.0.1 for a time-boxed Phase A feasibility and packaging prototype targeting the mandated Intel Core i5 Mac mini (16 GB RAM) and comparable x86-64 PC (16 GB RAM) reference hosts. Begin with the native CPU engine (`mujoco-core==4.0.1`) and its Python 3.11+ bindings, two independently versioned eight-servo `NinjaRobotPi0` profiles (humanoid and spider), procedural model generation (`MjSpec`) for the visual robot builder, and deterministic movement translation fixtures. Include paired Pi0 JSON and Python artifact generation plus a desktop Bluetooth Low Energy (BLE) physical-testing portal in the Minimum Viable Product (MVP) slice, while maintaining strict separation between software contract validation, simulation completion, physical hardware calibration, and device deployment.

### Evidence Labeling and Source Provenance

To serve both engineering developers and non-technical decision-makers, every claim in this evaluation is categorized into one of three evidence tiers: **Verified Fact** (directly confirmed from inspected source repositories, official MuJoCo 4.x release distributions, MCP specifications, or mathematical verification), **Technical Assumption** (an engineering baseline or modeling approximation adopted to unblock development while awaiting physical measurement or host benchmarking), and **Recommendation** (a concrete architectural, workflow, or risk-mitigation decision proposed for Ninja Motion Lab).

**Verified Fact (Source Provenance):** This evaluation inspects the local MuJoCo source checkout at commit `aa9a0eaef2a748cf86b2f7efc090f1393c2cfb57` (`4.0.1-28-gaa9a0eaef` in Git), whose build configuration (`../../RoboticsRepoReference/mujoco/CMakeLists.txt`) was bumped to `4.0.2` on 11 November 2026 immediately following the public release of MuJoCo 4.0.1. Repository evidence is keyed to `NinjaRobotPi0` at commit `752691160f33cde4f2dd6569e3503975a1e6a911`, `NinjaRobotPi5` at commit `a4260c896f62bea649b6fe27a8ecc02437564739`, and `NinjaRoboticPlatform` (the Ninja Robotics Education Platform) at commit `796b64bb6a0d629cfbff1e5d06d0bf9e6e79edc3`, supplemented by indexed local documentation in `NinjaRobotWiki_Librarian`.

## 1. MuJoCo Engine Overview and 4.0 Architecture

MuJoCo (Multi-Joint dynamics with Contact) is an open-source (Apache 2.0 license) general-purpose physics engine maintained by Google DeepMind. In robotics, a physics engine calculates how linked rigid bodies move and interact when subjected to gravity, motor torques, joint limits, and surface collisions. Unlike purely kinematic animation tools—which simply interpolate joint angles on screen even if a robot would tip over or pass through the floor—MuJoCo solves the equations of motion in generalized coordinates alongside convex contact optimization. For Ninja Motion Lab, this enables developers, educators, and AI coding agents to verify whether a programmed sequence of servo angles produces stable standing, walking, or turning under simulated gravity and actuator force bounds before running the code on physical hardware.

| Engine Layer | Inspected Local Source & API | Functional Role in Ninja Motion Lab |
| :--- | :--- | :--- |
| **Model Authoring & Compilation** | `../../RoboticsRepoReference/mujoco/src/xml` and `../../RoboticsRepoReference/mujoco/src/user` (`MjSpec`, `MjVfs`, `mj_compile`) | Parses MJCF (MuJoCo XML Format) or URDF (Unified Robot Description Format) files—or constructs models procedurally from the Visual Robot Builder via `MjSpec`—and compiles them into an immutable `mjModel` structure. |
| **Forward Dynamics & Stepping** | `../../RoboticsRepoReference/mujoco/src/engine/engine_forward.c` (`mj_forward`, `mj_step`, `mj_step1`, `mj_step2`) | Evaluates kinematics, collision detection, actuator forces, and contact constraints to integrate state over time. All mutable runtime variables (time, positions, velocities, controls, contacts) reside in an isolated `mjData` workspace. |
| **Native C & Python Bindings** | `../../RoboticsRepoReference/mujoco/include/mujoco/mujoco.h` and `../../RoboticsRepoReference/mujoco/python/mujoco` | Exposes C structs and functions to Python via zero-copy NumPy memory views, supporting procedural editing (`MjSpec`), virtual memory assets (`MjVfs`), and multi-threaded CPU batch rollouts (`mujoco.batch`). |
| **Visualization & Rendering** | `../../RoboticsRepoReference/mujoco/src/render` and `../../RoboticsRepoReference/mujoco/studio` (`mujoco.viewer`, `mujoco.mjrf`) | Decouples 3D drawing from physics stepping. Offers both the classic OpenGL renderer (in maintenance mode) and the modern Filament physically based renderer (PBR) and MuJoCo Studio interface. |

**Verified Fact (Reference Upstream Samples):** Within the local checkout, `../../RoboticsRepoReference/mujoco/model/humanoid/humanoid.xml` demonstrates hierarchical body, joint, and actuator composition; `../../RoboticsRepoReference/mujoco/sample/basic.cc` shows interactive windowed stepping; `../../RoboticsRepoReference/mujoco/sample/render.cc` demonstrates offscreen rendering; and `../../RoboticsRepoReference/mujoco/sample/testspeed.cc` isolates pure CPU stepping benchmarks from rendering overhead.

**Verified Fact (Key Changes in MuJoCo 4.0.0 and 4.0.1):** On 6 November 2026, MuJoCo 4.0.0 refactored the monolithic `mujoco` Python distribution into three packages: `mujoco-core` (minimal C library, Python bindings, classic OpenGL rendering, and `MjSpec`, depending strictly on `numpy`), `mujoco-studio` (MuJoCo Studio desktop/web viewers and Filament PBR bindings), and `mujoco` (a top-level metapackage installing both plus `glfw` and `pyopengl`). Version 4.0.0 also introduced a regression in sparse Cholesky factorization (`mju_cholFactorNumeric`, issue #3767) that merged rows with different descendants into a single supernode, feeding an incorrect Hessian factor to the Newton solver and causing slow convergence, erroneous accelerations, or divergence. MuJoCo 4.0.1 (released 11 November 2026) resolves this sparse solver bug.

In addition, version 4.0.1 updated `mj_loadAllPluginLibraries` to log a warning and skip unloadable dynamic libraries rather than calling `mju_error` and aborting startup (fixing a 4.0.0 crash caused by the Python-only USD decoder plugin). It also patched single-shot multicontact for cylinder edge collisions (#3748, #3752), though open issue #3877 notes that a box edge resting parallel to a cylinder side with `multiccd` enabled currently yields a single vertex-order-dependent contact point. Finally, the 4.0 series added `savecompiled` and `savecanonical` compiler flags to preserve raw user-authored XML structures during `MjSpec` export, fourth-order accurate Runge-Kutta-Munthe-Kaas (RK4) orientation integration for ball and free joints, and the `speculative` contact flag to prevent high-speed convex geometry tunneling.

## 2. Technical, Hardware, and Packaging Requirements

To align with the revised product baseline, Ninja Motion Lab must run reliably on an Intel Core i5 Mac mini with 16 GB RAM or a comparable x86-64 PC with 16 GB RAM. Evaluating this hardware target against MuJoCo 4.0.1's packaging reveals an important distinction between native C/C++ archives and Python wheel distributions.

| Target Host Platform | Published MuJoCo 4.0.1 Distribution Status (Verified) | Ninja Motion Lab Packaging & Qualification Strategy (Recommendation) |
| :--- | :--- | :--- |
| **macOS (Intel x86-64)**<br>*(Primary Baseline Host)* | GitHub Releases provides a universal (`x86_64` + `arm64`) `.dmg` native archive. However, PyPI `mujoco-core==4.0.1` prebuilt wheels target ARM64 (`macosx_11_0_arm64`). | **Critical Phase A Gate:** Running bare `pip install mujoco` on an Intel Mac falls back to an `sdist` source compile. Qualify and bundle a reproducible `x86_64` Python wheel build linked against the mounted universal `/Volumes/MuJoCo/mujoco.framework` (`MUJOCO_PATH` / `MUJOCO_PLUGIN_PATH`). |
| **macOS (Apple Silicon ARM64)**<br>*(Secondary Desktop Host)* | Native universal archive and prebuilt PyPI ARM64 wheels (`cp311`–`cp314`, `macosx_11_0+`) are published. | Supported out of the box via `pip install mujoco==4.0.1`. Requires `mjpython` launcher for passive OpenGL rendering on the main thread. |
| **Windows (x86-64 PC)**<br>*(Primary PC Baseline Host)* | Prebuilt native binaries and PyPI `x86_64` wheels are published. Studio Web Viewer WASM wheel (`mujoco-studio-wasm`) enabled in 4.0.1. | Qualify clean installation, integrated GPU OpenGL/Filament rendering, and WinRT BLE (`bleak`) on a Core i5 / 16 GB Windows 10/11 PC. Note open issue #3910 regarding standalone `mujoco_studio.exe` native save dialogs on Windows. |
| **Linux (x86-64 & AArch64)**<br>*(Secondary / Headless Host)* | Prebuilt PyPI wheels (`manylinux2014`, glibc 2.27/2.28) for both `x86_64` and `aarch64`. | Use `x86_64` for headless CI and secondary desktop qualification. **Verified Fact:** Availability of an `aarch64` Linux wheel does not establish runtime throughput or graphics support on Raspberry Pi Zero or Pi 5; simulation runs on the desktop host, not on the robot. |
| **Web Browser (WASM)** | `@mujoco/mujoco` on npm and `live.mujoco.org` exist. | **Recommendation:** Defer browser/WebAssembly embedding. WASM runs slower than native C and complicates local file isolation and desktop BLE integration. |

### Software Environment and Build Dependencies

- **Verified Fact (Python & Package Pinning):** MuJoCo 4.0+ dropped Python 3.10 support and requires CPython 3.11 or newer (3.11–3.15 supported). The MCP Python SDK (v2 `main` branch) likewise requires Python 3.11+. When upgrading an environment that previously had MuJoCo 3.x installed, developers must run `pip uninstall -y mujoco` prior to `pip install mujoco==4.0.1` so `pip` does not corrupt files migrated into `mujoco-core`.
- **Verified Fact (Interactive Rendering Contexts):** Headless physics stepping (`mujoco-core`) requires only `numpy` and no GPU context. Interactive 3D viewing via the classic passive viewer (`mujoco.viewer.launch_passive`) requires `glfw` and `pyopengl` (`mujoco-core[rendering]` or `mujoco`). On macOS, the operating system requires all GUI/OpenGL rendering calls to execute on the process's main thread; therefore, scripts using `launch_passive` must be invoked via the `mjpython` launcher distributed with `mujoco`. On Linux, windowed rendering uses X11 (GLFW), hardware-accelerated offscreen rendering uses EGL, and software offscreen rendering uses OSMesa.
- **Verified Fact (Source Compilation Toolchain):** If building `mujoco-core` wheels from source for the Intel Mac mini target, `../../RoboticsRepoReference/mujoco/CMakeLists.txt` and `cmake/MujocoDependencies.cmake` require CMake 3.16+, a C11 / C++20 compiler (with AVX instructions enabled on x86 builds in `cmake/MujocoOptions.cmake`), POSIX threads, and fetched libraries: TinyXML2 (XML parsing), Qhull (convex hulls), `libccd` (collision detection), and `miniz` (archive compression). Alternatively, Python bindings can be compiled against the prebuilt universal macOS DMG by mounting `/Volumes/MuJoCo` and setting `MUJOCO_PATH=/Volumes/MuJoCo` and `MUJOCO_PLUGIN_PATH=/Volumes/MuJoCo/MuJoCo.app/Contents/MacOS/mujoco_plugin`.

## 3. Core Simulation Capabilities for Ninja Motion Lab

Ninja Motion Lab requires simulating both pre-configured eight-servo robots (the Pi0 humanoid and spider) and user-assembled custom robots combining 180° positional servos, 360° continuous-rotation servos, and primitive geometric shapes (boxes, cylinders, spheres, capsules).

| Simulation Domain | MuJoCo 4.0.1 Mechanism (Verified Fact) | Application & Modeling Strategy in Ninja Motion Lab (Recommendation) |
| :--- | :--- | :--- |
| **Robot Structure & Visual Builder (`MjSpec`)** | Models are represented as kinematic trees of nested rigid `<body>` elements in MJCF or constructed procedurally in memory via `mujoco.MjSpec` and `mujoco.MjVfs`. Compiler flags `savecompiled="false"` and `savecanonical="false"` preserve raw authored transforms and units. | Maintain versioned MJCF files for bundled Pi0 robots (using a 6-DoF `<freejoint/>` on the torso/base for locomotion and a fixed-base bench variant for single-joint calibration). For the Visual Robot Builder, compile the user's `nml.assembly/1.0` graph through `MjSpec` (`mjs_addBody`, `mjs_addGeom`, `mjs_addFrame`, `mjs_attach`), merging fixed attachments into rigid links with analytical parallel-axis inertias. |
| **180° Positional Servos** | A rotational `<joint type="hinge"/>` paired with a `<position>` actuator shortcut (`mjs_setToPosition`). With `gear="1"`, the control input `mjData.ctrl[i]` represents the target angle in radians. | Map each BCM GPIO servo to a named hinge and gear-1 position actuator. Bound input angles via `ctrlrange` (matching calibrated limits within ±90°) and clamp motor torque via `forcerange`. Configure `dampratio="1"`, passive joint damping, and rotor armature with the `implicitfast` integrator to prevent saturation instability. |
| **360° Continuous-Rotation Servos** | An unrestricted hinge (`limited="false"`) driven by either a `<velocity>` actuator (`mjs_setToVelocity`) or an integrated-velocity `<intvelocity>` actuator with `actrange` clamping. | Support continuous-rotation modules in the Visual Builder and `nml.movement/1.1` schema using radian-per-second (rad/s) velocity segments. During Phase A/B, compare pure `<velocity>` + joint damping against `<intvelocity>` for wheeled locomotion stability. |
| **Ground Contact & Collision** | `<geom>` elements define collision pairs parameterized by `condim` (contact dimensionality), `friction` (sliding, torsional, rolling), `solref`, and `solimp`. | Separate detailed visual meshes (`../../NinjaRobotPi0/3Dmodels`) from simplified primitive collision shapes (capsules, boxes, spheres) on feet and limbs. Use a flat plane floor with configurable friction presets to detect foot slip, tipping, and unintended body-ground contact. |
| **Virtual Sensing & Diagnostics** | Direct access to `mjData` state arrays (`qpos`, `qvel`, `qfrc_actuator`, `contact`) plus virtual `<sensor>` elements (`jointpos`, `jointvel`, `touch`, `accelerometer`, `gyro`, `framequat`). | Sample commanded control vs. observed joint angle (`qpos`), actuator force saturation (`qfrc_actuator` hitting `forcerange`), base orientation quaternion, and contact events at every step. |
| **Pose Preview vs. Dynamic Stepping** | Assigning `mjData.qpos` directly and calling `mj_forward(m, d)` updates kinematics and contact geometry without time integration. Setting `mjData.ctrl` and calling `mj_step(m, d)` integrates full dynamics. | Expose two explicitly labeled modes in the UI: **Pose Preview (Geometry Only)** (`mj_forward`) for rapid keyframe inspection, and **Physics Run** (`mj_step`) for dynamic validation. Prohibit joint-state teleportation during a physics run. |

### Critical Actuator Physics Nuance: Saturation vs. Implicit Damping

**Verified Fact:** According to the official MuJoCo Modeling Guide, a `<position>` actuator defaults to velocity gain `kv="0"` and unlimited force. While clamping actuator output via `forcerange` is essential to prevent large setpoint steps from injecting unrealistic contact impulses into the floor, an actuator contributes zero implicit damping whenever its `forcerange` (or the joint's `actuatorfrcrange`) is saturated, because the clamped output force no longer varies with joint velocity. In that saturated regime, a single timestep $h$ can accelerate a lightweight robot foot or leg link by $h \times \text{forcerange} / M$, causing high-frequency chatter or solver divergence.

**Recommendation:** Every Ninja Motion Lab robot profile and builder-generated servo template should populate two passive `<joint>` attributes alongside actuator gains. First, configure **Reflected Rotor Armature** (`armature`) to represent the geared motor rotor inertia ($I_{\text{rotor}} N^2$), which frequently exceeds the structural inertia of small plastic links (such as robot ankles or feet), improves mass-matrix conditioning, and remains unconditionally active during force saturation. Second, configure **Passive Joint Viscous Damping** (`damping`), which enters the system mass matrix ($M + hD$) implicitly—even under standard Euler integration—at zero constraint-solver cost, damping high-frequency oscillation even when the servo hits its torque limit. Combined with `dampratio="1"` and `<option integrator="implicitfast"/>`, this provides numerically stable servo tracking.

## 4. System Integration Approach

Ninja Motion Lab unifies interactive desktop authoring, headless CLI batch testing, AI agent iteration over MCP, and physical Pi0 Bluetooth execution around a single local Python application service.

### Key Integration Mechanics

- **Robot Profile and Procedural Model Compilation (`MjSpec` & `MjVfs`):** Every robot configuration binds an MJCF model (either a trusted bundled XML or an assembly compiled from `nml.assembly/1.0`) to a versioned `nml.profile/1.0` JSON mapping. Instead of string-concatenating XML files on disk, the Visual Robot Builder constructs an in-memory `mujoco.MjSpec` (`spec = mujoco.MjSpec()`), populates rigid bodies (`mjs_addBody`), primitive collision geometries (`mjs_addGeom`), mounting frames (`mjs_addFrame`), hinges, and position/velocity actuators, and loads any binary mesh assets (`../../NinjaRobotPi0/3Dmodels`) through an in-memory Virtual File System (`with mujoco.MjVfs() as vfs:`). All joints and actuators are resolved by name (`model.joint(name)`, `model.actuator(name)`) at load time. Because a free-floating robot base (`<freejoint/>`) adds 7 position coordinates (3 Cartesian + 4 quaternion in `qpos`) but 6 velocity degrees of freedom (3 linear + 3 angular in `qvel`), joint states must always be indexed via `model.jnt_qposadr` and `model.jnt_dofadr` (or named bindings) rather than shared integer offsets.
- **Stepping Cadence, Observation Semantics, and Memory Safety:** In `mujoco-core`, calling `mj_step(m, d)` evaluates continuous dynamics at time $t$ and integrates `qpos` and `qvel` to $t + \Delta t$. Consequently, immediately after `mj_step`, `d.qpos` and `d.qvel` hold post-step state at $t + \Delta t$, whereas derived quantities (`d.xpos`, `d.xquat`, `d.contact`, sensor accelerations) still reflect pre-integration time $t$ unless `mj_forward` (or the `mj_step1` / `mj_step2` split) is executed. Additionally, Python slices of `MjData` arrays are live zero-copy views into C memory that mutate in-place on subsequent steps. We recommend standardizing on a candidate 2 ms physics timestep (500 Hz), a separate 10 ms control-update cadence (100 Hz, matching Pi0's PWM update loop), and a 30 Hz viewer frame target, while always invoking `.copy()` when recording state arrays or passing snapshots to the viewer (`d.qpos.copy()`).
- **Deterministic State Checkpoints (`mjSTATE_INTEGRATION`):** MuJoCo exposes `mj_stateSize`, `mj_getState`, `mj_setState`, and `mj_copyState` parameterized by `mjtState` bitflags. While `mjSTATE_PHYSICS` captures `qpos`, `qvel`, `act`, `history`, and `plastic`, full deterministic continuation requires `mjSTATE_INTEGRATION` (`mjSTATE_FULLPHYSICS | mjSTATE_USER | mjSTATE_WARMSTART`), which includes simulation time and solver warmstart accelerations (`qacc_warmstart`). Two `mjData` instances with identical `mjSTATE_INTEGRATION` produce bit-identical forward dynamics outputs. When saving optional continuation checkpoints within the same pinned engine/CPU environment, store the `mjSTATE_INTEGRATION` array alongside application trajectory-scheduler state, and invoke `mj_forward` upon restoration to repopulate derived fields.
- **Viewer Isolation and Local MCP `stdio` Server:** In `mujoco.viewer.launch_passive(m, d)`, calling `viewer.sync()` transfers GUI mouse perturbations and option toggles back into the `mjData` and `mjOption` structs passed to it. Meanwhile, the MuJoCo Studio Web Viewer (`mujoco.studio.launch_web`) binds an unauthenticated network listener across interfaces. We recommend excluding the Studio Web Viewer from the default architecture, passing a dedicated state copy to the local native viewer so user camera/mouse inspection cannot alter an authoritative physics run, and exposing AI agent capabilities exclusively over a local MCP `stdio` subprocess (`from mcp.server import MCPServer`).
- **Desktop BLE Portal Architecture (`bleak`):** The Education Platform's CodeIDE (`../../NinjaRoboticPlatform/src/services/bluetooth/BluetoothService.js`) communicates with Pi0 over Web Bluetooth (`navigator.bluetooth`), which is unavailable in standard CPython desktop processes. In the Python ecosystem, `bleak` (Bluetooth Low Energy platform Agnostic Klient, MIT license) provides an asynchronous (`asyncio`) cross-platform GATT client that bridges CoreBluetooth on macOS (10.11+), WinRT on Windows 10/11 (version 16299+), and BlueZ (5.43+ via D-Bus) on Linux. We recommend implementing the Ninja Motion Lab Bluetooth adapter using `bleak` in a dedicated `asyncio` daemon thread or worker, replicating CodeIDE's exact service/characteristic UUIDs (`constants.js`), payload chunker (`chunker.js`), and JSON command envelopes (`protocol.js`), while accounting for CoreBluetooth's use of OS-assigned UUIDs rather than hardware MAC addresses during macOS scanning.

## 5. NinjaRobot Ecosystem Compatibility Analysis

### Verified NinjaRobotPi0 Hardware and Software Contract

- **Verified Fact (Built-in Movement Libraries):** In `NinjaRobotPi0`, `../../NinjaRobotPi0/ninja_core/src/ninja_core/builtin_movements.py` resolves built-in movement packs by `robot_type` when all eight servo channels are active. If fewer than eight channels are configured, the humanoid profile can fall back to a generic home pose, whereas the spider profile has no partial built-in library. The Humanoid Default Pack (`../../NinjaRobotPi0/ninja_core/src/ninja_core/data/humanoid_defaults.json`) contains 37 sequences comprising 1,278 steps, and the Spider Default Pack (`../../NinjaRobotPi0/ninja_core/src/ninja_core/data/spider_defaults.json`) contains 20 sequences comprising 566 steps.
- **Verified Fact (Step Schema & Channel Mapping):** Both eight-servo profiles address actuators by Broadcom (BCM) GPIO pin numbers (`"20"` through `"27"`). Each step object contains `moves` (a dictionary mapping string GPIO keys to signed logical angle targets in degrees within −90.0° to +90.0°), a global `speed` mode (`"S"`, `"M"`, or `"F"`), and optional `per_servo_speeds` overrides. Omitted joints hold their previous target angle; steps carry no explicit timestamps or full-robot poses. As documented in `../../NinjaRobotPi0/DevelopmentPlanDoc/HumanoidBuildinMovements.md`, tuned humanoid locomotion sequences (walk, run, turn) actuate the fore/aft shoulder channels (24 and 25) where earlier baseline motions actuated arm channels (26 and 27). For the spider (`../../NinjaRobotPi0/DevelopmentPlanDoc/SpiderBuildinMovements.md`), the legacy OTTO adapter maps OTTO servo IDs 0 through 7 to BCM pins `[25, 24, 27, 26, 21, 20, 23, 22]` and converts unsigned degrees via $\text{signed\_deg} = \text{source\_deg} - 90$, whereas `spider_defaults.json` is already stored in tuned, signed logical degrees.
- **Verified Fact (HAL & PWM Pulse Mapping):** The Pi0 Hardware Abstraction Layer (`../../NinjaRobotPi0/ninja_core/src/ninja_core/hal.py`) selects active channels from core configuration and loads pulse calibration from `servo.json` via `../../NinjaRobotPi0/pi0servo/src/pi0servo/config/config_manager.py`. The servo driver (`../../NinjaRobotPi0/pi0servo/src/pi0servo/core/servo.py`, built atop the `pigpiod` hardware-timed PWM daemon) maps logical degrees to pulse widths in microseconds using two separate linear segments (below center and above center) and truncates the result to integer microseconds. Because hobby servos lack position encoders, any angle reported by the driver is reconstructed from the last commanded target or stored PWM pulse width—not a physical sensor measurement.

### Mathematical Translation and Reversible Export Pipeline

To translate between Pi0 movement packs and MuJoCo physics trajectories without cumulative timing drift or silent angle clipping, Ninja Motion Lab enforces a four-stage deterministic pipeline:

- **Bind Provenance and Explicit Initial Pose:** On physical Pi0 hardware, a movement sequence begins from whatever angle was last commanded, or the stored PWM pulse converted to degrees, or the calibration center if neither is known. Because step duration depends on angular distance $|\theta_{\text{target}} - \theta_{\text{start}}|$, leaving the initial pose implicit makes step 1's duration indeterminate. Every imported or authored movement must therefore bind a `profile_ref` (ID, version, SHA-256 hash), source dialect (`pi0_default` vs. `otto_legacy`), and a complete 8-channel initial pose.
- **Coordinate Frame and Angle Conversion:** Standardize all MuJoCo robot models on a right-handed Cartesian frame in SI units (metres, kilograms, seconds, radians) with `+X` forward, `+Y` left, and `+Z` up. Convert logical servo degrees $\theta_{\text{deg}}$ to model hinge radians $q_{\text{rad}}$ via:

  $$q_{\text{rad}} = q_{\text{zero\_rad}} + s \cdot (\theta_{\text{deg}} - \theta_{\text{neutral\_deg}}) \cdot \frac{\pi}{180}$$

  where $s \in \{-1, +1\}$ is the physical mounting sign and $q_{\text{zero\_rad}}$ is the model angle corresponding to $\theta_{\text{neutral\_deg}}$. Inverse conversion during export achieves round-trip precision with error below 10⁻¹² deg (≤ 10⁻⁶ rad acceptance gate).

- **Compile Group Timing and Sequence Easing:** As implemented in `../../NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py` and `../../NinjaRobotPi0/pi0servo/src/pi0servo/core/multi_servos.py`, each commanded servo $i$ in a step has nominal duration:

  $$T_{i,\text{sec}} = \frac{|\theta_{i,\text{target}} - \theta_{i,\text{start}}|}{600 \times (\text{speed\_percent}_i / 100) \times \text{mode\_factor}}$$

  where $\text{mode\_factor}$ is `0.50` (`S`), `0.75` (`M`), or `1.00` (`F`), and `per_servo_speeds` overrides the step's global speed mode when present. For a 90° move at 80% speed, nominal durations are 375 ms (`S`), 250 ms (`M`), and 187.5 ms → 188 ms (`F`). All joints in a step begin moving at the step's start time $t_{\text{start}}$, hold their target angle once their individual duration $T_i$ elapses, and the next step begins at $t_{\text{start}} + \max_i(T_i)$. In `../../NinjaRobotPi0/ninja_core/src/ninja_core/movement_controller.py`, a single-step sequence applies `inout_cubic` easing; a multi-step sequence applies `in_cubic` on the first step, `linear` on intermediate steps, and `out_cubic` on the final step. The native movement controller invokes `move_pins(..., force=True)` at a nominal 10 ms cadence, bypassing the driver's optional 0.1° small-motion skip.

- **Drift-Free Rounding and Dual Artifact Export (JSON + Python):** Compute all cumulative step start/end timestamps from exact unrounded floating-point durations first, then round each boundary once to nonnegative integer milliseconds using $\lfloor t_{\text{ms}} + 0.5 \rfloor$ (limiting boundary rounding error to ≤ 0.5 ms). Reject zero or negative speed values during runnable/export preflight. Generate both the native Pi0 JSON fragment (`movements` + `movement_robot_types`) and the executable Python script (`robot.servos.move_pins(...)` with explicit per-step easing, `force=True`, and inter-step `check_stop()` calls) from the same validated command schedule. Reject any user-edited canonical trajectory that introduces arbitrary dwell gaps, custom easing curves, or independent durations that cannot be represented within ≤ 0.5 ms and ≤ 10⁻⁶ rad by Pi0's S/M/F group scheduler.

### Cross-Platform Ecosystem Comparison

| Dimension | Ninja Robotics Education Platform (`NinjaRoboticPlatform`) | NinjaRobotPi0 (`NinjaRobotPi0`) | NinjaRobotPi5 (`NinjaRobotPi5`) |
| :--- | :--- | :--- | :--- |
| **Execution Producer & Consumer** *(Verified Fact)* | `/ide/editor` compiles a bounded Blockly Abstract Syntax Tree (AST) (`src/services/simulator/compiler.js`) and animates it in a Web Worker (`program.worker.js`). Transmits Python code to Pi0 over Web Bluetooth (`BluetoothService.js`). | `builtin_movements.py` validates named JSON steps; `MovementController` (`movement_controller.py`) dispatches grouped commands to `ServoGroup` (`multi_servos.py`). `SafeExecutor` (`safe_executor.py`) runs BLE-uploaded Python. | Agent → IDE → driver boundary (`ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/servo.py`). Public `servo.move` v1.0.0 is a typed action for one endpoint; `move_group` is internal only; no public Pi0 pack importer exists. |
| **Identities, Units & Timing** *(Verified Fact)* | Preview profiles (`src/services/simulator/profiles.js`, `runtime.js`) use BCM GPIO 20–27, signed logical degrees, and illustrative software timing without physics contact. | Uses BCM GPIO 20–27, signed logical degrees (±90° narrowed by `servo.json`), S/M/F speed modes, and concurrent group execution with per-servo completion times. | Supports `gpio12`, `gpio13`, and `hat_pwm0`–`hat_pwm15` (`config.py`); default config lists two GPIO endpoints. Public angle range is ±90°, speed defaults to `S`, and extra schema fields are rejected. |
| **Safety & Stop Semantics** *(Verified Fact)* | Browser preview playback is isolated from physical BLE `execute` and `stop` envelopes (`protocol.js`). | Validates sequence before execution, serializes movement calls, checks cooperative stop flags between groups, and can abort mid-group. | `servo.move` requires user confirmation, is cancellable and non-idempotent with a 10 s timeout, and is gated by `safety.py` readiness, calibration, and motion locks. |
| **Role in Ninja Motion Lab** *(Recommendation)* | Reuse channel naming, timing fixtures (`simulator.test.js`), and the exact BLE command/chunking protocol (`protocol.js`, `chunker.js`) for the desktop `bleak` portal. | **Primary MVP Target:** Import all 37 humanoid and 20 spider sequences; simulate in MuJoCo; export paired JSON and Python artifacts; execute reviewed tests over BLE. | **Gated Follow-On Milestone (FR-13):** Sequential calls to single-endpoint `servo.move` cannot preserve Pi0 concurrent group timing. Keep Pi5 export locked until a public grouped consumer and physical topology are verified. |

## 6. Limitations, Technical Challenges, and Mitigations

| Technical Challenge or Open Risk | Consequence if Unaddressed | Validation Protocol & Engineering Mitigation (Recommendation) |
| :--- | :--- | :--- |
| **1. Intel macOS PyPI Wheel Gap for MuJoCo 4.0.1** *(Verified Fact)* | `pip install mujoco==4.0.1` on the required Intel Core i5 Mac mini baseline attempts a source build and fails if CMake or `/Volumes/MuJoCo` headers are absent. | **Phase A Packaging Gate:** Build and cache a verified `macosx_x86_64` wheel linked against the official universal MuJoCo 4.0.1 `.dmg` framework (`MUJOCO_PATH`), and verify offline installation on both Intel Mac mini and Windows/Linux x86-64 PCs before Phase B. |
| **2. Unmeasured Physical Link Inertias, CoM, and Mounting Signs** *(Technical Assumption)* | Printable CAD files (`../../NinjaRobotPi0/3Dmodels`) exist, but unverified mass distribution, center of mass (CoM), or inverted servo mounting signs (`+1` vs. `−1`) will cause false balance or backward joint sweeps. | Label all baseline morphological parameters as `estimated` in the UI and `nml.profile/1.0` schema. Keep shoulder channels named `shoulder_24` and `shoulder_25` until physical axis orientation (Education left/right vs. Pi0 fore/aft) is measured. |
| **3. Servo Torque Saturation, Backlash, and Power Sag** *(Verified Fact)* | A MuJoCo `<position>` actuator approximates an ideal PD controller; when `forcerange` saturates, implicit velocity damping drops to zero, risking high-frequency link oscillation or masking real-world brownouts. | Populate passive joint `damping` and rotor `armature` on every joint, use `dampratio="1"` with `implicitfast`, and run a parameter sensitivity sweep across timestep (1–4 ms), gains, and floor friction. |
| **4. Continuous-Rotation Servo Hardware Consumer Gap** *(Verified Fact)* | Users can build 360° wheeled robots in the Visual Builder, but Pi0's native movement JSON and `move_pins` API accept only positional angles (degrees), not angular velocities (rad/s). | Support 360° servos fully in the Visual Builder, `nml.movement/1.1` schema (`control_mode: "velocity"`), and MuJoCo simulation (`<velocity>` / `<intvelocity>`), while blocking Pi0 hardware export for velocity channels with a clear `unsupported_control_mode` diagnostic until a Pi0 speed consumer is added. |
| **5. Desktop BLE OS Differences & Uncertain Link Drop** *(Verified Fact)* | Native Python cannot use browser `navigator.bluetooth`; CoreBluetooth on macOS hides MAC addresses behind UUIDs; and a dropped BLE connection cannot automatically stop a running Pi0 script. | Use `bleak` in an isolated `asyncio` worker for cross-platform GATT transport. Require human confirmation in the portal before every run, display unknown hardware state on link loss, and never auto-retry interrupted transfers. |
| **6. Untrusted Model Includes & Unbounded Agent Loops** *(Technical Risk)* | Malicious XML `<include>` tags, external mesh paths, or runaway MCP tool calls could read outside the project directory or exhaust host RAM/CPU. | Enforce path canonicalization under the project root, load assets strictly via scoped `MjVfs`, cap runs at 600 s simulated time / 300 s wall time / 100 MB output, and disable the unauthenticated Studio Web Viewer. |

## 7. Phased Implementation Roadmap and Acceptance Gates

| Phase | Core Engineering Deliverables | Mandatory Acceptance Gate & Rollback Strategy |
| :--- | :--- | :--- |
| **Phase A: Engine, Intel Host & BLE Spike** | Pin Python 3.11 and `mujoco-core==4.0.1`; qualify Intel Core i5 Mac mini (`x86_64`) and Windows/Linux PC (`x86_64`) installation; verify `MjSpec`/`MjVfs` compilation, interactive viewer frame pacing (≥ 30 FPS at 1280×720), `bleak` BLE discovery/chunk transfer, and MCP `stdio` handshake. | **Gate:** Clean offline install, deterministic reset/step/cancel, working keyboard/accessible UI shell, and verified `bleak` + MCP client pairing on reference hosts.<br>**Rollback:** Retain headless runner and adjust UI shell/viewer backend if native passive viewer fails accessibility or Intel packaging checks. |
| **Phase B: Pi0 Baselines & Builder Compiler** | Author versioned 8-servo Humanoid and Spider profiles (`nml.profile/1.0`); build deterministic importer/compiler for all 37 humanoid (1,278 steps) and 20 spider (566 steps) sequences; implement `nml.assembly/1.0` to `MjSpec` compiler for 180° and 360° servos. | **Gate:** 100% content/timing parity on golden fixtures (≤ 0.5 ms rounding error, ≤ 10⁻⁶ rad angle round-trip), explicit estimated parameter badges, and stable standing/walking physics runs.<br>**Rollback:** Revert to pinned profile/engine hashes without mutating source files. |
| **Phase C: MVP End-to-End Application** | Deliver Visual Builder, Simulate workspace, Results inspector/comparator, MCP `stdio` server (`lab.*` tools), paired Pi0 JSON + Python exporter, and gated Pi0 Bluetooth Portal (`Run on Robot` + `Stop`). | **Gate:** Pass all MVP goals (G-01–G-06, G-08–G-10), non-functional bounds (NFR-01–NFR-10), mocked BLE failure injection, and supervised stock Pi0 hardware trials.<br>**Rollback:** Atomic file replacement preserves prior validated artifacts on any crash or abort. |
| **Phase D: Physical Calibration & Pi5 Expansion** | Execute authorized physical measurement protocol for Pi0 links/servos; design and qualify a public grouped-movement consumer and profile adapter for `NinjaRobotPi5` (FR-13). | **Gate:** Publish measured confidence intervals per hardware revision; pass all five Pi5 capability gates (§12 of PRD) before unlocking Pi5 export labels.<br>**Rollback:** Downgrade validation badge to `Simulation tested` if hardware tolerances fail. |

## 8. Evidence Appendix and Repository References

| Repository / Documentation Domain | Inspected Paths, Commits, and Official Links | Verification Status & Notes |
| :--- | :--- | :--- |
| **MuJoCo Engine Checkout & Official 4.x Docs** | Local checkout `aa9a0eaef2a748cf86b2f7efc090f1393c2cfb57` (`4.0.1-28-gaa9a0eaef`, declaring `4.0.2` in `../../RoboticsRepoReference/mujoco/CMakeLists.txt`), `cmake/MujocoDependencies.cmake`, `cmake/MujocoOptions.cmake`, `include/mujoco/mujoco.h`, `include/mujoco/mjtype.h`, `src/engine/engine_forward.c`, `python/pyproject.toml`. Official links: 4.0.1 Release, 4.0.0 Release, PyPI `mujoco` 4.0.1, Model Editing (`MjSpec`), Simulation Guide, Modeling Guide, XML Reference, Python Bindings. | **Verified Fact:** Public release 4.0.1 verified on 17 November 2026. Runtime performance on Intel Mac mini / PC requires Phase A benchmark qualification. |
| **NinjaRobotPi0 (`752691160f33cde4f2dd6569e3503975a1e6a911`)** | **Core & HAL:** `../../NinjaRobotPi0/ninja_core/src/ninja_core/builtin_movements.py`, `movement_controller.py`, `hal.py`, `safe_executor.py`, `api_wrappers.py`, `ninja_agent.py`.<br>**Data & Docs:** `data/humanoid_defaults.json` (37 sequences / 1,278 steps), `data/spider_defaults.json` (20 sequences / 566 steps), `../../NinjaRobotPi0/3Dmodels`, `DevelopmentPlanDoc/HumanoidBuildinMovements.md`, `SpiderBuildinMovements.md`.<br>**Driver (`pi0servo`):** `../../NinjaRobotPi0/pi0servo/src/pi0servo/core/servo.py`, `core/multi_servos.py`, `motion/calculator.py`, `config/config_manager.py`. | **Verified Fact:** Software contracts, pin mappings, and timing math verified. Physical link inertias and servo torque under load require Phase D measurement. |
| **Ninja Robotics Education Platform (`796b64bb6a0d629cfbff1e5d06d0bf9e6e79edc3`)** | **Simulator:** `../../NinjaRoboticPlatform/src/services/simulator/compiler.js`, `program.worker.js`, `profiles.js`, `runtime.js`, `simulator.test.js`.<br>**BLE & CodeIDE:** `../../NinjaRoboticPlatform/src/services/bluetooth/BluetoothService.js`, `protocol.js`, `chunker.js`, `constants.js`, `../../NinjaRoboticPlatform/src/services/blockly/generators.js`. | **Verified Fact:** BLE protocol envelopes, chunking, and simulator preview profiles inspected. |
| **NinjaRobotPi5 (`a4260c896f62bea649b6fe27a8ecc02437564739`)** | **IDE & Servo Adapter:** `../../NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/config.py`, `servo.py`, `safety.py`, `tests/test_servo.py`. | **Verified Fact:** Single-endpoint `servo.move` v1.0.0 verified; no public grouped Pi0 pack importer exists. |
| **Local Librarian Wiki Snapshots (`NinjaRobotWiki_Librarian`)** | **Education:** `../../NinjaRobotWiki_Librarian/wikis/NinjaRoboticsPlatformWiki/wiki/concepts/robot-simulation.md`, `ble-robot-communication.md`.<br>**Pi0:** `../../NinjaRobotWiki_Librarian/wikis/ninjarobot_pi0_Wiki/wiki/concepts/humanoid-otto-waypoint-library.md`, `spider-otto-waypoint-library.md`, `motion-system-and-easing.md`, `references/installation-and-wiring.md`.<br>**Pi5:** `../../NinjaRobotWiki_Librarian/wikis/ninjarobot_pi5_wiki/wiki/concepts/architecture.md`, `features-and-tools.md`. | **Draft / Unverified Trust (`stale: false`):** Cross-checked against repository source files, which govern where any discrepancy exists. |
| **MCP & BLE Standards** | MCP Server Tools Specification (2026-07-28), MCP `stdio` Transport Specification (2026-07-28), MCP Python SDK README, and Bleak GATT Client Documentation. | **Verified Fact:** Primary protocol specifications for MCP `stdio` and cross-platform Python BLE. |

---

# Document 2: Validated Product Requirements Document (`NinjaMotionLab_PRD.md`)

**Date:** 17 November 2026 · **Status:** Validated Product Requirements Document (Implementation & Hardware Qualification Pending)

This Product Requirements Document (PRD) defines the functional, non-functional, architectural, and data-contract requirements for Ninja Motion Lab. It incorporates and validates the Intel Core i5 / 16 GB RAM desktop baseline, the Visual Robot Builder (`MjSpec` pipeline), and the Pi0 Bluetooth Low Energy (BLE) Portal with paired JSON and Python movement exports, aligned with the companion MuJoCo Evaluation Report.

**Evidence & Requirement Labels:** Throughout this PRD, **Verified Fact** denotes behavior confirmed directly from inspected repository code, MuJoCo 4.0.1 release files, or MCP specifications; **Proposed Requirement** denotes a product, schema, or engineering design choice mandated for Ninja Motion Lab; and **Validation Required** identifies an acceptance condition or benchmark that must be empirically demonstrated on target hardware before claiming product support.

## 1. Product Overview and Evidence Model

Ninja Motion Lab is a standalone, local desktop application for designing, simulating, comparing, and exporting movements for Ninja Robots. Users can select a bundled `NinjaRobotPi0` configuration (the eight-servo Humanoid or Spider) or construct a custom robot in the Visual Robot Builder using 180° positional servos, 360° continuous-rotation servos, and primitive 3D geometries. Powered by MuJoCo 4.0.1, the application simulates how commanded joint trajectories behave under gravity, finite servo torque, joint damping, and ground contact. Both human developers (via the graphical UI or Command-Line Interface, CLI) and AI coding agents (via the Model Context Protocol, MCP) operate against the exact same local validation and simulation service.

**Verified Fact (Distinction from Education Browser Simulator):** The existing Ninja Robotics Education Platform (`/ide/editor`) includes a browser-based Blockly simulator that previews kinematic joint animations and virtual peripherals. While its channel mappings and timing rules serve as comparison fixtures, it does not simulate rigid-body contact dynamics, gravity tipping, or motor saturation. Ninja Motion Lab provides full contact-dynamics simulation locally and interfaces with physical Pi0 robots using the existing Pi0 runtime and CodeIDE BLE contracts.

### Four-Tier Artifact Evidence Model

To prevent users or AI agents from mistaking a plausible 3D animation for hardware-safe deployment, Ninja Motion Lab tracks four independent evidence states on every movement artifact:

| Evidence Status | Exact Meaning and System Invariant (Proposed Requirement) |
| :--- | :--- |
| **1. Contract Checked** | The movement artifact satisfies the software schema, pin mapping, angle range, and schedule representability checks of a named target adapter (e.g., `pi0_default` or `canonical`). |
| **2. Simulation Tested** | A bounded MuJoCo physics run completed (`complete: true`) under a recorded engine version, robot profile hash, initial pose, and environment configuration. **Note:** A run can be *Simulation Tested* even if the robot tipped over or failed motion criteria. |
| **3. Physically Validated** | An independently authorized hardware experiment confirmed that physical angle tracking, timing, contact stability, and displacement matched simulation within pre-agreed tolerances for one specific physical assembly and surface. |
| **4. Deployed** | A separate operator workflow installed the artifact onto a device or executed it through the explicitly confirmed Pi0 Bluetooth Portal (`Run on Robot`), recorded separately from offline file download. |

**Strict Invariant:** These four tiers are stored as distinct structured fields, never collapsed into a single green "Safe" badge. Passing a MuJoCo simulation can never automatically grant **Physically Validated** or **Deployed** status.

## 2. Product Goals and Success Metrics

All numerical metrics below are **Proposed Acceptance Targets** (**Validation Required** on the reference hosts prior to release):

| ID | Product Goal | Observable Acceptance Measure | Accountable Owner & Milestone |
| :--- | :--- | :--- | :--- |
| **G-01** | **Reuse existing Pi0 movement libraries without loss** | Import 100% of current defaults: 37 sequences / 1,278 steps (`humanoid_defaults.json`) and 20 sequences / 566 steps (`spider_defaults.json`). Verify SHA-256 content hashes, signed degree targets, speed overrides, omitted-joint holds, and cumulative step timings against golden fixtures. | Adapter Lead / MVP (Phase B/C) |
| **G-02** | **Deliver actionable physics diagnostics** | Both bundled Pi0 profiles run under gravity, bounded actuator `forcerange`, passive joint damping/armature, and ground contact, producing target-vs-observed angle traces and contact/fall diagnostics across stand, single-joint, and gait scenarios while displaying estimated parameter badges. | Simulation Lead / MVP (Phase B/C) |
| **G-03** | **Produce reliable, reversible software exports** | 100% of accepted Pi0 JSON and Python exports pass native `builtin_movements.py` and `move_pins` consumer conformance fixtures; 100% of unrepresentable schedules or out-of-range angles are rejected with field-level diagnostics and zero silent clipping. | Adapter Lead / MVP (Phase C) |
| **G-04** | **Maintain responsive performance on baseline hosts** | On both the Intel Core i5 Mac mini (16 GB RAM) and comparable x86-64 PC (16 GB RAM), a 60-second 8-servo gait scenario achieves headless Real-Time Factor (RTF) ≥ 1.0 (simulated time ÷ wall-clock time); interactive 3D display achieves ≥ 30 frames/s at 1280×720; peak application RAM remains ≤ 2 GB. | Application Lead / Packaging Gate (Phase A/C) |
| **G-05** | **Enable bounded AI agent iteration via MCP** | At least one pinned MCP client completes the full loop (configure → validate → run → inspect → revise → export), including invalid-input self-correction (`isError: true`) and job cancellation, over `stdio` without shell or unconfirmed device access. | Integration Lead / MVP (Phase C) |
| **G-06** | **Guarantee deterministic local repeatability** | Across 10 consecutive reruns of each release fixture on the same pinned host/engine environment, contact/fall event classifications are 100% identical and maximum joint-angle deviation is ≤ 10⁻⁶ rad. Cross-host tolerances (Intel macOS vs. Windows/Linux x86-64) are measured and published separately. | QA Lead / MVP (Phase C) |
| **G-07** | **Preserve a rigorous path to NinjaRobotPi5** | Complete all five Pi5 capability gates in §12 (physical endpoint topology, public grouped consumer, concurrent timing parity, error/stop recovery, and supervised device validation) before enabling any "Pi5-ready" export claim. | Pi5 Adapter & Hardware Owners / Follow-On (Phase D) |
| **G-08** | **Ensure full keyboard and non-animated accessibility** | 100% of core authoring, simulation, and inspection workflows operate via keyboard navigation and structured text/table views; stakeholders can identify model confidence, failed checks, and export targets without reading code or relying on 3D animation. | UX Lead / MVP (Phase C) |
| **G-09** | **Build custom robots visually without XML editing** | A user visually assembles, saves, and reopens both an articulated 180° positional-servo robot and a 360° continuous-rotation wheeled robot, compiles valid MJCF via `MjSpec`, and runs physics on both with 100% pass rate on transform, axis, inertia, and actuator fixtures. | Builder Lead / MVP (Phase C) |
| **G-10** | **Execute supervised Pi0 hardware tests over BLE** | Paired JSON and Python exports pass native wrapper fixtures; stock Pi0 humanoid and spider complete explicit connect → review → `Run on Robot` → observe → `Stop` workflows over `bleak` BLE, including permission-denied, chunk-interruption, and link-loss recovery tests. | Integration & QA Leads / MVP (Phase C) |

## 3. Target Users and Core Use Cases

| Target User Persona | Primary Workflow Task | Expected Product Outcome |
| :--- | :--- | :--- |
| **Robot Movement Developer** | Import an existing Pi0 gait (walk or turn), adjust step angles or speed modes, and compare physics runs. | Identify joint tracking lag, foot slip, or tipping in MuJoCo before triggering an explicitly confirmed Pi0 Bluetooth hardware run. |
| **Robotics Educator / Learner** | Explore how servo angle commands and speed modes interact with gravity, inertia, and floor friction. | Inspect clear anatomical joint labels, single-step replay, force-saturation warnings, and plain-language explanations of model assumptions. |
| **AI-Assisted Developer** | Prompt an MCP-connected coding agent to test gait variations across bounded parameter sweeps. | Receive deterministic `result_id` summaries, tracking RMSE metrics, and validated export artifacts inspectable in the UI or CLI. |
| **Robot / Profile Maintainer** | Measure a physical robot assembly or calibrate a new servo batch. | Publish a versioned `nml.profile/1.0` JSON, MJCF asset hash, and physical-validation evidence record. |
| **Hardware Safety Reviewer** | Audit a candidate movement before classroom or lab deployment. | Verify paired JSON/Python payloads, check initial-pose preconditions in the manifest, and monitor live execution with an immediate `Stop` control. |

## 4. Product Scope and Phased Release Gates

| Capability Area | MVP Scope (Required for First Release) | Out of MVP Scope / Gated for Later Phases |
| :--- | :--- | :--- |
| **Robot Profiles** | Separate 8-servo Pi0 Humanoid and Spider profiles with explicit `source_verified` vs. `estimated` parameter confidence badges. | Physical measurement calibration (Phase D); `NinjaRobotPi5` topology and grouped consumer adapter (FR-13, Phase D). |
| **Visual Robot Builder** | Rooted kinematic tree builder supporting 180° positional servos, 360° continuous-rotation servos, and box, cylinder, sphere, and capsule primitives compiled via `MjSpec`. | Closed-loop kinematic chains (four-bar linkages requiring equality weld/connect constraints), custom CAD mesh sculpting, and deformable bodies. |
| **Movement Authoring** | Import `humanoid_defaults.json` and `spider_defaults.json`; require complete initial pose; edit named joint segments, durations, and cubic/linear easing in `nml.movement/1.1`. | Legacy OTTO pack import is isolated as a distinct adapter that never overwrites tuned defaults. Automated reinforcement-learning gait synthesis is deferred. |
| **Physics Simulation** | Local CPU stepping (`mujoco-core==4.0.1`), distinct Pose Preview (`mj_forward`) and Physics Run (`mj_step`), interactive 3D viewing/replay, and headless execution. | GPU batch acceleration (`mujoco-mjx`, `mujoco-warp`), browser WebAssembly port, and on-Pi controller simulation. |
| **Diagnostics & Results** | `nml.result/1.0` JSON manifest, CSV time-series trace, joint tracking RMSE/max error, actuator saturation duration, base orientation, and contact/fall summaries. | Video file encoding, synthetic camera/LiDAR rendering queues, sensor noise injection, and electrical current/thermal modeling. |
| **AI & CLI Integration** | Local MCP `stdio` server (`lab.*` tools) and CLI sharing the core validation and job supervision service. | Remote network/HTTP MCP transports, multi-user cloud workspaces, and autonomous unconfirmed hardware execution. |
| **Hardware Export & BLE** | Canonical movement JSON, paired Pi0 native JSON fragment + Python script (`move_pins`), and desktop `bleak` Bluetooth Portal for stock Pi0 robots. | Pi0 hardware export for 360° continuous-rotation velocity channels (blocked until a Pi0 speed consumer exists); Pi5 hardware export. |

**Verified Planning Boundary:** Generating these two specification documents requires no changes to `PlatformWiki`; any future integration into the Ninja Robotics Education Platform (`/ide`) must name its affected canonical wiki pages and follow the repository's documentation workflow.

## 5. Software and Hardware Baseline Requirements

| System Layer | Mandated Product Baseline (Proposed Requirement) | Qualification & Packaging Gate (Validation Required) |
| :--- | :--- | :--- |
| **Reference Desktop Hosts** | 1. Apple Mac mini (Intel Core i5, 16 GB RAM), SSD storage.<br>2. x86-64 PC (Comparable CPU performance, 16 GB RAM) running Windows 10/11 (primary) or Linux x86-64 (secondary), SSD storage. | Record exact CPU generation, OS build, integrated GPU driver, and RAM in Phase A benchmarks. Both hosts must pass G-04 (RTF ≥ 1.0 headless, ≥ 30 FPS at 1280×720, ≤ 2 GB RAM) before claiming support. |
| **Python Runtime** | CPython 3.11 (or 3.11+) in an isolated virtual environment with pinned `numpy` and dependency lockfiles (SHA-256 package hashes). | Must install reproducibly and execute full build, simulate, and export workflows completely offline once installed. |
| **Physics Engine** | `mujoco-core==4.0.1` (or full `mujoco==4.0.1` metapackage for viewer support). | **Intel macOS Qualification:** Because PyPI `mujoco-core==4.0.1` wheels target `arm64` on macOS while the native `.dmg` is universal (`x86_64` + `arm64`), Phase A must qualify and package a prebuilt `x86_64` wheel linked against `/Volumes/MuJoCo/mujoco.framework` (`MUJOCO_PATH`). An Intel build failure is a blocking defect, never grounds to silently substitute Apple Silicon. |
| **3D Viewer & UI Shell** | Release-matched native viewer (`mujoco.viewer` with `mjpython` on macOS, or `mujoco-studio` Filament bindings) paired with an accessible desktop UI shell. | Phase A must verify keyboard navigation, timeline scrubbing, pause/step/replay, and WCAG 2.2 AA contrast. Exclude Studio's unauthenticated Web Viewer listener. |
| **Bluetooth LE Stack** | `bleak` asynchronous Python GATT client bridging CoreBluetooth (macOS), WinRT (Windows 10/11), and BlueZ (Linux). | Verify OS Bluetooth permission prompts, UUID/device discovery, chunked payload transmission, notification subscriptions, and stop commands on both Intel Mac mini and x86-64 PC. |
| **MCP SDK & Protocol** | Official MCP Python SDK (v2, Python ≥ 3.11) pinned as a tested pair with the 2026-07-28 MCP Specification over `stdio` transport. | Validate tool discovery (`tools/list`), Draft 2020-12 `inputSchema` / `outputSchema`, `structuredContent`, `isError: true`, and `stdin` EOF shutdown against a named MCP client. |

## 6. Functional Requirements

Requirements marked **MVP** are mandatory for the initial product release; requirements marked **Gate** unlock only after passing their designated hardware/consumer qualification gates.

| ID / Priority | Functional Requirement | Observable Acceptance Criteria |
| :--- | :--- | :--- |
| **FR-01 / MVP** | **Local Project & Artifact Registry** | Create, save, and reopen local projects containing pinned profile refs, assemblies, movements, and results completely offline. Verify SHA-256 hashes on load; missing or modified assets trigger a recoverable diagnostic before any run. |
| **FR-02 / MVP** | **Bundled Pi0 Humanoid & Spider Profiles** | Select separate 8-servo Humanoid and Spider profiles (BCM 20–27); inspect physical-to-model joint mappings, limits, and `source_verified` vs. `estimated` parameter badges; reject mismatched movement packs. |
| **FR-03 / MVP** | **Lossless Pi0 Movement Library Import** | Import `humanoid_defaults.json` (37 sequences / 1,278 steps) and `spider_defaults.json` (20 sequences / 566 steps) as pure data without executing hardware drivers or overwriting source files; report exact JSON line/field locations for malformed steps. |
| **FR-04 / MVP** | **Immutable Movement Revision Authoring** | Edit a copy of a canonical movement and its complete 8-joint initial pose; support undo/redo; enforce finite angles and continuous, non-overlapping time intervals; save as a new immutable `movement_id` without altering historical run inputs. |
| **FR-05 / MVP** | **Distinct Pose Preview vs. Physics Run Modes** | Clearly label **Pose Preview** (`mj_forward`, geometry/kinematics only) vs. **Physics Run** (`mj_step`, full actuator dynamics, gravity, and contact). Prohibit direct `qpos` teleportation during an active physics run. |
| **FR-06 / MVP** | **Interactive Simulation Playback Controls** | Support Run, Pause, Single-Step (advances one physics timestep $\Delta t$ and returns to paused), Reset (restores recorded initial state into a fresh run), Replay (reads recorded trace), and Cancel (≤ 250 ms ack, ≤ 2 s worker termination). |
| **FR-07 / MVP** | **Bounded Simulation Environment Configuration** | Configure allowlisted physics timesteps (default candidate 2 ms), run duration (≤ 600 s), gravity presets, floor friction presets, and profile-approved actuator gains/force limits; record all resolved values in `config_id`. |
| **FR-08 / MVP** | **Diagnostics Inspection & Run Comparison** | Display commanded vs. observed joint angle curves, actuator `forcerange` saturation intervals, foot/body-ground contact events, and base tilt; allow side-by-side comparison of two `result_id`s after highlighting any differences in profile, model, or options. |
| **FR-09 / MVP** | **Reproducible Result Manifests & Traces** | Write atomic `nml.result/1.0` JSON manifests and CSV traces recording completion status, units, pre/post-step sampling semantics, and full SHA-256 provenance; mark cancelled or unstable runs (`NaN` or divergence) with `complete: false`. |
| **FR-10 / MVP** | **Canonical & Pi0 Target Export Validation** | Validate inverse coordinate mapping, narrowed profile angle bounds, native schema compliance, and S/M/F schedule representability (≤ 0.5 ms timing error, ≤ 10⁻⁶ rad angle error); preview exact output and separate the provenance manifest from the native payload. |
| **FR-11 / MVP** | **Unified CLI and MCP `stdio` Tool Surface** | Expose identical validation, compilation, simulation, comparison, and export logic across UI, CLI, and MCP `stdio` tools (`lab.*`); enforce identical path isolation, schema checks, and resource budgets. |
| **FR-12 / MVP** | **Versioned Robot & Profile Adapter Architecture** | Load new robot profiles or builder-generated models without modifying runner/supervisor code; reject unknown major schema versions (fail closed) and require explicit migration for incompatible revisions. |
| **FR-13 / Gate** | **Verified NinjaRobotPi5 Target Export** | Unlock Pi5 movement export only after passing all five §12 gates (fitted endpoint topology, public grouped consumer, concurrent group timing fixtures, safety/stop recovery, and supervised device validation). Never relabel a Pi0 pack as Pi5-compatible. |
| **FR-14 / Gate** | **Physical-Validation Evidence Attachment** | Attach a **Physically Validated** record only from an independently authorized hardware experiment specifying exact assembly revision, floor surface, power supply, observer, protocol, and measured tracking error. |
| **FR-15 / MVP** | **Visual Robot Builder (Modular Assembly)** | Add, snap, rotate, detach, duplicate, rename, and delete 180° positional servos, 360° continuous-rotation servos, and primitive geometries (box, cylinder, sphere, capsule) with undo/redo, numeric offset/axis inspectors (mm / m), and deterministic save/reopen. |
| **FR-16 / MVP** | **Procedural `MjSpec` Model & Inertia Compiler** | Validate the rooted assembly tree (`nml.assembly/1.0`—rejecting cycles, disconnected parts, zero axes, or non-positive dimensions), compute analytical link masses and parallel-axis inertia tensors, compile MJCF via `MjSpec`/`MjVfs`, and highlight invalid parts in the 3D canvas. |
| **FR-17 / MVP** | **360° Continuous-Rotation Servo Simulation** | Author signed angular-velocity segments (rad/s) with explicit acceleration bounds (rad/s²) and zero-speed stop segments in `nml.movement/1.1`; simulate torque-limited velocity actuation (`<velocity>` / `<intvelocity>`); block Pi0 angle-only hardware export with `unsupported_control_mode`. |
| **FR-18 / MVP** | **Paired Pi0 JSON & Python Artifact Export** | Compile a single validated Pi0 command schedule into both a native JSON fragment (`movements` + `movement_robot_types`) and an executable Python script (`robot.servos.move_pins` with explicit per-step easing, `force=True`, and `check_stop()`), bundled with a manual installation guide. |
| **FR-19 / MVP** | **Gated Pi0 Bluetooth Portal (`Run on Robot`)** | Discover and connect to a Pi0 via `bleak` BLE, query `robot_info` to verify `robot_type` and active BCM pins against the profile, require human confirmation of initial pose and `Run on Robot`, transmit chunked Python via the CodeIDE `execute` contract, track correlated status/logs, and provide an immediate `Stop` button. |

## 7. Non-Functional Requirements

| ID | Category | Specification and Acceptance Target (Proposed Requirement) |
| :--- | :--- | :--- |
| **NFR-01** | **Local Privacy & Secret Isolation** | Building, simulation, and file export operate 100% offline with zero cloud telemetry or open network listeners. BLE radio communication starts only upon explicit user connection. Project provenance stores only an allowlisted calibration subset (`servo.json` pulse/angle bounds); Wi-Fi credentials, API keys, and private robot configs are never copied into project files or logs. |
| **NFR-02** | **Strict Input & Path Sandboxing** | The simulation engine accepts only trusted bundled MJCF or MJCF procedurally compiled by Ninja Motion Lab (`MjSpec`/`MjVfs`) from validated data. Reject arbitrary user XML `<include>` tags, external file references, C plugins, and unreviewed Python scripts. Canonicalize all paths under the project root after symlink resolution and test traversal rejection. |
| **NFR-03** | **Bounded Compute & Storage Budgets** | Enforce defaults of 1 active simulation worker and at most 4 queued jobs; cap each job at 600 s simulated duration, 300 s wall-clock time (including paused time), and 100 MB output artifacts. Cap input movement payloads at 10 MB and 100,000 segments. Acknowledge cancellation within ≤ 250 ms and terminate unresponsive worker processes within ≤ 2 s, preserving partial diagnostics marked `complete: false`. |
| **NFR-04** | **Decoupled Performance & Frame Pacing** | Meet G-04 on both reference hosts (RTF ≥ 1.0 headless; ≥ 30 FPS at 1280×720; ≤ 2 GB RAM). Publish headless throughput, p50/p95 step times, display frame pacing, and peak memory. The 3D viewer may drop display frames under load but must never skip physics integration steps or alter simulated time. |
| **NFR-05** | **Numerical Repeatability** | Meet G-06 (≤ 10⁻⁶ rad max joint deviation and identical event classifications across 10 reruns on the same pinned environment). Document cross-architecture floating-point tolerances separately without promising bitwise identity across different CPU microarchitectures. |
| **NFR-06** | **Crash-Safe Atomic Persistence** | Project saves, movement revisions, and result manifests must write to temporary files and commit via atomic filesystem replacement. Simulated crash, disk-full, cancellation, and invalid-model tests must leave prior artifacts intact and reconcile interrupted jobs as failed (`interrupted`) on restart. |
| **NFR-07** | **Accessibility (WCAG 2.2 AA)** | Every action in Build, Simulate, and Physical Test views must be keyboard-reachable with visible focus indicators, accessible labels, text/table alternatives for all 3D and chart diagnostics, non-color-only status indicators, WCAG 2.2 AA contrast, and reduced-motion support. |
| **NFR-08** | **Modular Contract Maintainability** | Version `nml.profile`, `nml.movement`, `nml.assembly`, `nml.job`, and `nml.result` schemas independently. Pure translation, timing, and schema conformance unit tests must execute in headless CI without GPU contexts or physical robots. |
| **NFR-09** | **Structured Observability & MCP Stream Hygiene** | Assign a unique correlation ID (`job_id` / `request_id`) and structured error code to every operation. Per the MCP `stdio` specification, `stdout` must carry exclusively newline-delimited JSON-RPC 2.0 protocol messages; all application logs and MuJoCo warnings must route to `stderr` or scoped log files. |
| **NFR-10** | **Honest Fidelity & Anti-Misrepresentation** | Expose estimated model parameters and the exact four-tier evidence state across UI, CLI, MCP `structuredContent`, and export manifests. Automated test gates must prove that preview-only, cancelled, failed, or uncalibrated runs can never acquire a **Physically Validated** badge. |

## 8. User Experience, Visual Builder, and Bluetooth Portal Design

The desktop workspace is organized into three primary views—**Build**, **Simulate**, and **Physical Test**—surrounding a shared project/profile header, component palette, hierarchical assembly tree, interactive 3D viewport, multi-track movement timeline, joint inspector, diagnostics comparison drawer, and Bluetooth portal.

### Workspace and Bluetooth Portal State Requirements

The UI must clearly communicate system state without relying on color alone or hiding errors behind 3D animations:

| Workspace / Portal State | Required Application Behavior and User Recovery Path (Proposed Requirement) |
| :--- | :--- |
| **Empty Project** | Offer bundled Pi0 Humanoid and Spider starter projects plus a "New Custom Robot" builder action; state clearly that no physical robot connection is required. |
| **Loading / Compiling (`MjSpec`)** | Show current compilation stage, disable conflicting edits, and keep a responsive `Cancel` button active. |
| **Invalid or Mismatched Input** | Highlight the exact offending joint, segment timestamp, or builder connector in both the inspector table and 3D canvas; display the permitted range and leave the source file untouched. |
| **Missing or Changed Profile Hash** | Report the expected vs. actual SHA-256 hash; allow locating the exact pinned profile or running an explicit migration/revalidation; never silently substitute a similar robot model. |
| **Ready (Approximate Model)** | Permit bounded physics runs while displaying a prominent **Estimated Parameters — Not Physically Validated** banner near the `Run` control. |
| **Running / Paused** | Display simulated clock (ms) separately from elapsed wall-clock time (s), active `job_id`, live tracking/contact counters, and keyboard-accessible `Pause`, `Single-Step`, and `Cancel` buttons. |
| **Completed (Criteria Failed)** | Distinguish computation completion (`status: "succeeded"`) from motion quality failure (e.g., `base_tilt_exceeded` or `unexpected_body_ground_contact`); explain each failed check in plain language. |
| **Cancelled / Budget Exceeded** | Retain partial CSV traces and diagnostics marked `complete: false` and provide a one-click **Retry from Initial State** action. |
| **Graphics Backend Unavailable** | Gracefully disable the 3D canvas with a clear diagnostic (e.g., missing OpenGL driver or missing `mjpython` launcher on macOS) while keeping CLI/headless simulation and tabular result inspection fully functional. |
| **BLE Portal: Disconnected / Discovering / Permission Denied** | Explain OS Bluetooth permission requirements (macOS CoreBluetooth / Windows WinRT / Linux BlueZ); list discovered devices without opening any connection until selected. |
| **BLE Portal: Connected — Incompatible vs. Ready** | Query `robot_info` on connection; if `robot_type` or active BCM GPIO pins do not match the movement's profile, lock `Run on Robot` and display the exact pin mismatch. |
| **BLE Portal: Transferring / Received / Running** | Distinguish local BLE chunk transmission completion (`execute_received`) from active robot execution (`execution_status: running`); stream correlated `execution_log` events. |
| **BLE Portal: Stop Requested / Connection Lost** | Keep a prominent `Stop` button active during execution. If BLE link drops mid-run, immediately display hardware state as **Unknown — Link Lost**, provide local physical power/stop instructions, and prohibit automatic resume or code re-transmission upon reconnect. |

### Visual Robot Builder Specification (`nml.assembly/1.0`)

The Builder palette provides a 180° Positional Servo module, a 360° Continuous-Rotation Servo module, and four parametric primitives (Box, Cylinder, Sphere, Capsule). Each servo module defines a fixed housing frame, an actuated output-shaft frame, and typed mounting connectors. Users snap compatible connectors together, rotate around the connector axis, and fine-tune offsets in millimetres (mm UI display, stored internally as SI metres m).

The MVP builder enforces a rooted kinematic tree (`nml.assembly/1.0`), rejecting kinematic loops, disconnected bodies, duplicate IDs, non-positive dimensions, or zero-length joint axes. Fixed geometry attachments merge into a single rigid link in the compiled `MjSpec`, with link mass and a positive-definite 3×3 inertia tensor computed analytically from primitive densities/masses via the parallel-axis theorem. Resizing any part automatically recomputes link inertia and invalidates prior simulation runs for that revision.

## 9. System Architecture and Component Boundaries

| Architectural Component | Core Responsibility and Isolation Boundary (Proposed Requirement) |
| :--- | :--- |
| **Scoped Project Registry** | Resolves immutable object IDs (`project_id`, `profile_ref`, `assembly_id`, `movement_id`, `config_id`, `result_id`) to canonicalized project-local paths and verifies SHA-256 hashes. External tools cannot pass raw filesystem paths. |
| **Profile & `MjSpec` Model Loader** | Compiles trusted bundled MJCF or builder `nml.assembly/1.0` graphs via `mujoco.MjSpec` and in-memory `mujoco.MjVfs`; resolves joints/actuators by name; configures `dampratio="1"`, `forcerange`, `ctrlrange`, passive `damping`, and `armature`. |
| **Movement Compiler** | Translates Pi0 JSON (`pi0_default` / `otto_legacy`) into canonical `nml.movement/1.1` trajectories (radians and integer milliseconds), applying the 600°/s duration formula, sequence cubic easing, and single-pass `floor(ms + 0.5)` rounding. |
| **Bounded Job Supervisor & Worker** | Runs each simulation inside an isolated Python worker process owning a single mutable `MjData` instance; enforces NFR-03 wall-clock/memory/output budgets and handles clean checkpoint cancellation. |
| **Trajectory Controller & Recorder** | Samples target trajectories at the configured control cadence (e.g., 10 ms), writes `mjData.ctrl`, steps physics (`mj_step` at 2 ms), copies state slices via `.copy()`, and recomputes post-step contact/orientation metrics. |
| **Target Export Validator** | Verifies schedule representability and angle bounds; generates paired Pi0 native JSON (`movements`) and executable Python (`robot.servos.move_pins` with explicit per-step easing and `check_stop()`) plus a SHA-256 provenance manifest. |
| **Desktop BLE Portal (`bleak`)** | Implements the CodeIDE BLE protocol (`../../NinjaRoboticPlatform/src/services/bluetooth/protocol.js` and `chunker.js`) over `bleak` (CoreBluetooth / WinRT / BlueZ), enforcing human confirmation before sending the `execute` envelope to Pi0's `SafeExecutor` (`../../NinjaRobotPi0/ninja_core/src/ninja_core/safe_executor.py`). |

## 10. AI Integration and MCP Tool Requirements

Ninja Motion Lab exposes its capabilities to AI coding agents over the Model Context Protocol (MCP) (2026-07-28 specification) using the standard input/output (`stdio`) transport.

**Verified Fact (MCP `stdio` & Tool Rules):** Under the 2026-07-28 specification, the MCP client launches the server as a local subprocess (`from mcp.server import MCPServer`). Messages on `stdin` and `stdout` are single-line JSON-RPC 2.0 payloads delimited by `\n` with no embedded newlines. The server must never write non-MCP text to `stdout`; all logging routes to `stderr`. Every tool defines a strict JSON Schema Draft 2020-12 `inputSchema` (`additionalProperties: false`) and `outputSchema`, returning validated JSON inside `structuredContent` (paired with a serialized `TextContent` block for backwards compatibility). Input validation and domain failures return `isError: true` inside the tool result so the LLM can self-correct.

### Complete MCP Tool Surface (`lab.*`)

Every tool requires `project_id` and rejects unknown fields:

| MCP Tool Name | Required & Bounded Optional Inputs (`inputSchema`) | Validated Structured Output (`structuredContent`) |
| :--- | :--- | :--- |
| `lab.list_profiles` | `project_id`; optional `cursor`, `limit` (≤ 100) | `profiles[]` (ID, version, SHA-256 hash, `robot_type`, confidence summary) and `next_cursor`. |
| `lab.list_modules` | `project_id`; optional `category` (`servo_positional`, `servo_continuous`, `primitive`) | Catalog of builder modules with connector schemas, dimension bounds, and parameter provenance. |
| `lab.save_assembly_revision` | `project_id`, optional `base_assembly_id`, complete `nml.assembly/1.0` document | New immutable `assembly_id`, SHA-256 hash, and structural validation report. |
| `lab.validate_assembly` | `project_id`, `assembly_id` | `valid` boolean, tree/inertia/connector diagnostics, simulation eligibility, and target-export eligibility. |
| `lab.compile_robot` | `project_id`, `assembly_id`, `request_key` | Compiled `profile_ref` (`id`, `version`, `sha256`), generated MJCF asset hash, and computed link inertias. |
| `lab.configure_simulation` | `project_id`, `profile_ref`, bounded settings (scene preset, timestep, duration, actuator overrides) | Immutable `config_id`, resolved numerical settings, warnings, and configuration SHA-256 hash. |
| `lab.import_movement` | `project_id`, `source_artifact_id`, explicit `dialect` (`pi0_default` / `otto_legacy`), `profile_ref`, complete BCM-keyed `initial_pose` (degrees) | New `movement_id`, source hash, conversion report (step count, duration, rounding delta), and warnings. |
| `lab.save_movement_revision` | `project_id`, `base_movement_id`, complete `nml.movement/1.0` or `1.1` document | New immutable `movement_id`, SHA-256 hash, and continuity/limit validation report. |
| `lab.validate_movement` | `project_id`, `movement_id`, `config_id`; optional `target` (`canonical`, `pi0`, `pi5`) | `valid` boolean, `errors[]`, `warnings[]`, target schedule representability, and relevant hashes. |
| `lab.run_simulation` | `project_id`, `movement_id`, `config_id`, `request_key`; optional lower budgets | `job_id`, initial job state (`queued`/`running`), and input hashes (idempotent for identical `request_key` + inputs). |
| `lab.get_job` | `project_id`, `job_id` | `nml.job/1.0` snapshot with `state`, `execution_mode`, `progress`, timestamps, `result_id`, and structured error. |
| `lab.cancel_job` | `project_id`, `job_id` | `job_id`, updated state, `cancel_requested: true`, and whether the job was already terminal. |
| `lab.get_result` | `project_id`, `result_id`; optional `metric` filter, `cursor`, sample `limit` (≤ 1,000) | `nml.result/1.0` summary, tracking/contact/fall metrics, and paginated trace rows (never raw unrestricted files). |
| `lab.compare_results` | `project_id`, `result_id_a`, `result_id_b` | Provenance/option diff report, metric deltas, compatibility warnings, and comparison artifact ID. |
| `lab.export_movement` | `project_id`, `movement_id`, `target` (`canonical`/`pi0`/`pi5`), `profile_ref`, `request_key`; optional `formats` (`json`, `python`) | Exported artifact IDs/hashes, validation manifest, and preconditions (`pi5` returns `unsupported_target` until gated). |
| `lab.get_device_status` | `project_id` | Current BLE portal connection state, discovered/connected Pi0 `robot_info`, and active pin compatibility. |
| `lab.prepare_physical_test` | `project_id`, `movement_id`, `export_artifact_id`, `device_id` | Staging `test_request_id` bound to artifact hash and device ID. Requires human click on `Run on Robot` in UI. |
| `lab.get_physical_test` | `project_id`, `test_request_id` | Correlated BLE transfer/execution status (`awaiting_user_confirmation`, `running`, `stopped`, `completed`, `unknown`) and logs. |
| `lab.stop_physical_test` | `project_id`, `test_request_id` | Dispatches immediate BLE stop command for an active test and reports robot acknowledgment or unknown link state. |

### Job Lifecycle and Error Schema (`nml.job/1.0`)

Representative `nml.job/1.0` JSON payload returned by `lab.get_job`:

```json
{
  "schema_version": "nml.job/1.0",
  "job_id": "job-0001",
  "state": "running",
  "execution_mode": "advancing",
  "progress": {
    "simulation_ms": 1200,
    "requested_ms": 5000
  },
  "created_at": "2026-11-17T00:00:00Z",
  "started_at": "2026-11-17T00:00:01Z",
  "cancel_requested": false,
  "input_refs": {
    "movement_id": "move-0001",
    "config_id": "config-0001"
  },
  "warnings": [
    "profile_contains_estimated_parameters"
  ]
}
```

Structured application errors returned across UI, CLI, and MCP (`isError: true`) conform to `{ "code": string, "message": string, "field_path"?: string, "retryable": boolean, "details"?: object }` using standardized error codes: `invalid_input`, `unsupported_version`, `profile_mismatch`, `missing_asset`, `unrepresentable_export`, `unsupported_control_mode`, `unsupported_target`, `budget_exceeded`, `queue_full`, `request_conflict`, `engine_failure`, `interrupted`, and `artifact_not_found`.

## 11. Robot Movement Data Structure and Export Requirements

### Versioned Robot Profile Schema (`nml.profile/1.0`)

Each profile binds one physical/model revision to named joints and records parameter-level provenance. Shoulder channels on the Pi0 humanoid retain stable identifiers `shoulder_24` and `shoulder_25` until physical axis measurements reconcile the Education simulator's left/right labels with Pi0's fore/aft documentation.

Illustrative `nml.profile/1.0` fragment (showing explicit MuJoCo 4.0.1 damping/armature fields and provenance; numerical dynamics values are illustrative placeholders for schema structure rather than calibrated humanoid measurements):

```json
{
  "schema_version": "nml.profile/1.0",
  "id": "pi0-humanoid-revision-a",
  "version": "0.1.0",
  "robot_type": "humanoid",
  "frame": {
    "handedness": "right",
    "forward": "+X",
    "left": "+Y",
    "up": "+Z"
  },
  "units": {
    "length": "m",
    "angle": "rad",
    "mass": "kg"
  },
  "joints": {
    "left_hip": {
      "model_joint": "left_hip",
      "model_actuator": "left_hip_position",
      "control_mode": "position",
      "hardware": {
        "family": "pi0",
        "bcm_gpio": 20
      },
      "mapping": {
        "sign": 1,
        "zero_rad": 0.0,
        "logical_neutral_deg": 0.0
      },
      "logical_range_deg": [-90.0, 90.0],
      "speed_percent": 80,
      "dynamics": {
        "armature_kg_m2": 0.0005,
        "damping_nm_s_rad": 0.05,
        "forcerange_nm": [-0.25, 0.25],
        "dampratio": 1.0
      },
      "evidence": {
        "mapping": "source_verified",
        "mounting_sign": "estimated",
        "dynamics": "estimated"
      }
    }
  }
}
```

### Canonical Movement Schema (`nml.movement/1.0` and `1.1`)

Canonical movements store time in nonnegative integer milliseconds (`ms`) and angles in finite radians (`rad`) (or angular velocities in `rad/s` for continuous-rotation servos in `nml.movement/1.1`). Every movement references an exact `profile_ref` (including its SHA-256 hash) and a complete `initial_pose`. Supported positional easing values are `linear` ($u$), `in_cubic` ($u^3$), `out_cubic` ($1 - (1 - u)^3$), and `inout_cubic` ($4u^3$ for $u < 0.5$, else $1 - (-2u + 2)^3 / 2$).

Illustrative `nml.movement/1.1` document supporting both positional (`position`) and continuous-rotation (`velocity`) segments:

```json
{
  "schema_version": "nml.movement/1.1",
  "id": "hip-test-001",
  "profile_ref": {
    "id": "pi0-humanoid-revision-a",
    "version": "0.1.0",
    "sha256": "REPLACE_WITH_EXACT_PROFILE_FILE_SHA256_HASH"
  },
  "units": {
    "time": "ms",
    "angle": "rad",
    "angular_velocity": "rad/s"
  },
  "initial_pose": {
    "left_hip": 0.0,
    "right_hip": 0.0,
    "left_foot": 0.0,
    "right_foot": 0.0,
    "shoulder_24": 0.0,
    "shoulder_25": 0.0,
    "left_arm": 0.0,
    "right_arm": 0.0
  },
  "duration_ms": 250,
  "omitted_joint_policy": "hold",
  "segments": [
    {
      "joint": "left_hip",
      "control_mode": "position",
      "start_ms": 0,
      "end_ms": 250,
      "from_rad": 0.0,
      "to_rad": 1.5707963267948966,
      "easing": "inout_cubic"
    }
  ],
  "provenance": {
    "origin": "authored_example",
    "contract_checked": true,
    "simulation_tested": false,
    "physical_validation": "none",
    "deployed": false
  }
}
```

### Paired Pi0 Native JSON and Python Export Formats

When exporting a validated positional movement for `NinjaRobotPi0`, the export adapter emits three synchronized files from a single schedule:

- **Native Pi0 JSON Fragment (`<movement_name>.pi0.json`):** Compatible with `../../NinjaRobotPi0/ninja_core/src/ninja_core/builtin_movements.py`, containing zero extraneous fields:

```json
{
  "movements": {
    "lab_hip_review": [
      {
        "moves": {
          "20": 30.0,
          "21": -30.0
        },
        "speed": "M"
      }
    ]
  },
  "movement_robot_types": {
    "lab_hip_review": "humanoid"
  }
}
```

- **Executable Pi0 Python Script (`<movement_name>.pi0.py`):** Compatible with `../../NinjaRobotPi0/ninja_core/src/ninja_core/safe_executor.py` and `api_wrappers.py`. Because `robot.servos.move_pins` defaults to single-step easing if called repeatedly, the generator sets `easing` explicitly on every step (`in_cubic` → `linear` → `out_cubic` for multi-step sequences, or `inout_cubic` for a single step), passes `force=True`, and checks `check_stop()` between steps:

```python
# Generated by Ninja Motion Lab (nml.export/1.0)
# Target: NinjaRobotPi0 SafeExecutor / api_wrappers
# Precondition: Initial logical pose and calibration must match export manifest.

def run_lab_hip_review(robot, check_stop):
    if check_stop():
        return False
    # Step 1 of 2: cubic ease-in
    ok = robot.servos.move_pins(
        {"20": 30.0, "21": -30.0},
        speed_mode="M",
        per_servo_speeds={},
        easing="in_cubic",
        force=True
    )
    if not ok or check_stop():
        return False
    # Step 2 of 2: cubic ease-out
    ok = robot.servos.move_pins(
        {"20": 0.0, "21": 0.0},
        speed_mode="M",
        per_servo_speeds={},
        easing="out_cubic",
        force=True
    )
    return bool(ok)

run_lab_hip_review(robot, check_stop)
```

- **Export Validation Manifest (`<movement_name>.manifest.json`):** Records source, canonical, profile, and output SHA-256 hashes, adapter version, maximum rounding delta (≤ 0.5 ms), angle round-trip delta (≤ 10⁻⁶ rad), required initial logical pose and `servo.json` calibration preconditions, linked `result_id` (if simulated), and `physical_validation: "none"`.

## 12. Constraints, Qualification Gates, and Technical Risks

### Desktop Host and BLE Release Qualification

Before MVP release, engineering and QA must execute and record the following qualification suites on both the Intel Core i5 Mac mini (16 GB RAM) and comparable x86-64 PC (16 GB RAM):

- **Intel macOS & x86-64 PC Clean-Install Gate:** Verify offline installation of Python 3.11, `mujoco-core==4.0.1` (using the qualified Intel `x86_64` wheel/framework build on macOS), viewer dependencies, `bleak`, and MCP SDK, plus G-04 performance benchmarks (RTF ≥ 1.0, ≥ 30 FPS at 1280×720, ≤ 2 GB RAM).
- **Mocked BLE Fault-Injection Suite:** Exercise `bleak` and the CodeIDE protocol handler against mocked Pi0 peripherals covering malformed JSON envelopes, mismatched `robot_info` pin maps, interrupted chunk transfers, duplicate/out-of-order `execution_status` events, dropped acknowledgments, busy robot locks, mid-run stop requests, and sudden BLE link loss.
- **Supervised Physical Pi0 Progression:** Under an authorized test procedure with external servo power and common ground (`../../NinjaRobotPi0/DevelopmentPlanDoc/SpiderBuildinMovements.md`), progress from single-joint sweeps to grouped static poses, standing balance, and representative humanoid/spider walks, measuring actual `Stop` latency and documenting local power-cutoff recovery.

### Mandatory NinjaRobotPi5 Capability Gate (FR-13)

**Verified Fact:** Inspected `NinjaRobotPi5` code (`../../NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/config.py` and `servo.py`) supports `gpio12`, `gpio13`, and `hat_pwm0`–`hat_pwm15`, but its public action `servo.move` v1.0.0 moves only a single endpoint per call with confirmation, cancellation, and a 10 s timeout. Calling single-endpoint `servo.move` sequentially does not reproduce Pi0's concurrent multi-servo group timing.

Unlocking Pi5 movement export (FR-13) requires passing all five gates below:

- **Confirmed Hardware Topology & Profile:** Document an actual assembled Pi5 humanoid or spider mapping named joints to specific `gpio*` / `hat_pwm*` endpoints with calibrated neutral pulses, signs, angle bounds, and actuator limits verified across the `Agent -> IDE -> driver` boundary.
- **Supported Public Grouped Consumer:** Identify or ratify a separate `NinjaRobotPi5` repository proposal for a public, versioned multi-servo movement consumer that preserves IDE safety locks (`safety.py`), confirmation, and deduplication.
- **Concurrent Group Timing Conformance:** Prove via conformance fixtures that all joints in a step start synchronously, hold upon individual completion, and advance steps after the maximum joint duration within measured hardware tolerances.
- **Mocked Fault & Stop Recovery:** Verify behavior on disabled endpoints, narrowed calibration bounds, motion-lock contention, 10 s action timeouts, mid-group stop/cancel, and connection loss—ensuring recovery never silently resumes motion.
- **Authorized Physical Pi5 Validation:** Complete supervised single-joint, grouped-pose, stand, and gait trials on physical Pi5 hardware, recording measured tracking/timing errors before enabling the Pi5 export target.

## 13. Future Development Opportunities

| Priority | Opportunity | Prerequisite Gate and Product Value |
| :--- | :--- | :--- |
| **1. Required Follow-On** | **`NinjaRobotPi5` Adapter & Validated Exports** | Pass all five §12 Pi5 gates to achieve cross-generation movement portability between Pi0 and Pi5. |
| **2. High** | **Measured Pi0 System Identification (`mujoco.sysid`)** | Use physical joint-tracking and foot-friction measurements (Phase D) with MuJoCo 4.0's `mujoco.sysid` capabilities to narrow model uncertainty bounds. |
| **3. High** | **Pi0 Velocity Consumer for 360° Servos** | Propose a separate `pi0servo` / `ninja_core` firmware extension for continuous-rotation speed control (rad/s) to unlock hardware export for builder-created wheeled robots. |
| **4. Medium** | **Multi-Threaded CPU Parameter Sweeps (`mujoco.batch`)** | Leverage MuJoCo 4.0's deterministic CPU `mjBatch` (`mujoco.batch`) API to let AI agents evaluate gait stability across surface friction and mass perturbations in parallel. |
| **5. Later** | **Education Platform (`/ide`) & Blockly Integration** | Scope a dedicated contract and `PlatformWiki` update to bridge Ninja Motion Lab profiles and validated movements back into the browser `/ide/editor` workflow. |
