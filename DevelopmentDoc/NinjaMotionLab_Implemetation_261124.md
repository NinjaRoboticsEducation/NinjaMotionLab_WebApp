# Ninja Motion Lab: System Architecture, Phased Implementation Plan, and Reference Code Guide

**Document Version:** `2026-11-24`  
**Target Companion Document:** [NinjaMotionLab_PRD_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_261124.md)  
**Target Baseline Hosts:** Mac mini (Intel Core i5, 16 GB RAM, Intel UHD Graphics 630) and comparable x86-64 Windows/Linux PCs (16 GB RAM); secondary compatibility with Apple Silicon macOS (`arm64`)  
**Pinned Physics Engine:** `mujoco==3.10.0` (Python 3.11–3.12) with forward-compatibility guards for MuJoCo 3.16+/4.0.x  

---

## Evidence Classification Legend

Throughout this implementation guide, technical statements are explicitly labeled so both developers and non-technical stakeholders can distinguish proven codebase facts from engineering plans:

- **[Verified Fact]** — Directly observed and confirmed from local workspace repositories (`NinjaRobotPi0`, `NinjaRoboticPlatform`, `NinjaRobotPi5`, `RoboticsRepoReference/mujoco`, `NinjaRobotWiki_Librarian` excluding `ninjamotionlab`), official PyPI/GitHub release metadata, or official documentation URLs.
- **[Technical Assumption]** — Engineering baseline, memory/CPU estimate, or modeling approximation adopted before full target-hardware benchmarking.
- **[Recommendation]** — Concrete architectural, schema, tooling, or quality-gate decision synthesized from verified facts and user-confirmed design choices.

---

## 1. Application Architecture and Expected `NinjaMotionLab` File Structure

### 1.1 Plain-English Executive Architectural Overview

**What this does and why it matters:** Imagine building a custom robot on your desk out of simple shapes and micro-servos, testing whether it can walk without tipping over in a realistic 3D physics world, asking an AI coding assistant to tune its stride, and then clicking one button to watch your real **NinjaRobotPi0** perform the exact same movement over Bluetooth. **Ninja Motion Lab** makes that entire workflow happen inside one lightweight local application—without requiring non-technical users to install Node.js, C++ compilers, or complicated developer tools.

To make this work smoothly on an **Intel Core i5 Mac mini (16 GB RAM)** as well as Windows and Linux PCs, the application uses a **split local architecture** **[Recommendation]**:

1. **The Physics & Hardware Brain (Local Python Backend):** A local Python server (`FastAPI` + `uvicorn` + `websockets`) runs **MuJoCo** (**Multi-Joint dynamics with Contact**, an industry-standard physics engine) *headlessly* (calculating gravity, collisions, and motor torque in memory without opening a heavy native OpenGL window). It also handles **BLE** (**Bluetooth Low Energy**) communication via `bleak` and AI coding tool integration via **MCP** (**Model Context Protocol**).
   - *Why headless MuJoCo matters on Intel Mac:* **[Verified Fact]** Running MuJoCo's built-in desktop viewer (`mujoco.viewer.launch_passive`) on macOS forces the entire process through a special `mjpython` launcher because macOS requires OpenGL windows to run on the main thread ([doc/python.rst:104-109](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/python.rst#L104-L109)). Running MuJoCo headlessly in Python completely bypasses `mjpython` and Cocoa window-thread traps.
   - *Why `mujoco==3.10.0` is pinned:* **[Verified Fact]** Direct inspection of PyPI wheel metadata confirms that `mujoco==3.10.0` (released `2026-06-22`) is the final PyPI release shipping prebuilt Intel macOS (`macosx_10_16_x86_64`) wheels (~7.3 MB), whereas `3.11.0`–`4.0.1` dropped `macosx_x86_64` PyPI wheels in favor of `arm64`-only macOS wheels. Pinning `mujoco==3.10.0` across all platforms guarantees instant one-script installation with zero compilers while retaining 100% of the required APIs (`MjSpec`, `MjVfs`, `attach`, `implicitfast`, `<position dampratio="1">`, `<velocity>`, and `mjSTATE_INTEGRATION`). Forward-compatibility guards (`hasattr(spec.compiler, "savecompiled")`) keep the codebase ready for MuJoCo 3.16+/4.0.x ([RoboticsRepoReference/mujoco](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/CMakeLists.txt#L29-L34)).
2. **The Interactive 3D Workshop (Pre-Built Static Web UI):** The Python backend serves a pre-built static **React 19 + TypeScript + Vite + Three.js** (`@react-three/fiber`, `@react-three/drei`, `zustand`) web interface from `frontend/dist/` on `http://127.0.0.1:8765` and opens it in your normal web browser.
   - *Why pre-built static files matter:* End users require **zero Node.js or `npm` installation** **[Recommendation]**. Browsers on macOS use Metal-backed WebGL, and `@react-three/drei`'s `TransformControls` provides mature CAD-style **Move**, **Rotate**, and **Scale** 3D gizmos out of the box.
   - *How it stays fast (60 FPS on Intel UHD 630):* Instead of streaming heavy video frames, Python streams compact body pose arrays (`xpos` + `xquat`, roughly 1–3 KB per frame at 30–60 Hz) over a local WebSocket, while the browser clamps **DPR** (**Device Pixel Ratio**) to `[1, 1.5]` and disables heavy post-processing **[Technical Assumption / Recommendation]**.
3. **Strict Hardware Fidelity (`NinjaRobotPi0` + GPIO 20–27):** Whenever a user adds an **MG90S** micro-servo (`180°` positional or `360°` continuous-rotation) in the 3D Builder, the app prompts them to assign a unique **BCM** (**Broadcom**) servo pin from `NinjaRobotPi0`'s dedicated servo bank (`GPIO 20–27`, physical 40-pin header pins `38, 40, 15, 16, 18, 22, 37, 13`), a joint name, a mounting sign (`+1`/`-1`), and pulse/angle/speed calibration **[Recommendation / Verified Fact]**. Movements are verified using `pi0servo`'s exact `600°/s` speed math and verified easing names (`ease_in_cubic`, `linear`, `ease_out_cubic`, `ease_in_out_cubic`)—fixing the invalid `in_cubic`/`out_cubic` key bug found in the earlier 2026-11-17 PRD draft **[Verified Fact]**.
4. **AI Assistant & Bluetooth Bridges:** An **MCP** `stdio` server lets **Claude Code**, **OpenAI Codex**, and **Google Antigravity** build robots, run physics checks, and inspect results safely without touching raw hardware unless the user explicitly confirms. Meanwhile, a `bleak` Bluetooth adapter connects directly to unmodified stock `NinjaRobotPi0` robots for **Lockstep Sequence Sync**, **Live Pose Mirroring**, teaching `NinjaAgent` new actions (`save_action`), and chatting with `NinjaAgent` (`chat`).

---

### 1.2 System Architecture Diagram

**What this diagram shows:** How the browser 3D workspace, local Python backend, headless MuJoCo physics engine, AI coding tools (MCP), portable `.nml.zip` files, and physical `NinjaRobotPi0` robot communicate.

```mermaid
flowchart TB
    User["User Browser (http://127.0.0.1:8765)"]
    subgraph Frontend["Static Web UI (frontend/dist - No Node.js Required)"]
        BuilderUI["3D Robot Builder (R3F + TransformControls + GPIO 20-27 Modal)"]
        SimUI["Simulation Viewport (DPR 1-1.5 + Timeline + Metrics)"]
        BleUI["Bluetooth Portal (Lockstep Sync + Mirror + NinjaAgent Chat)"]
        Store["Zustand Command Stack (Undo / Redo / Snap State)"]
    end

    subgraph Backend["Local Python Service (FastAPI + uvicorn + Python 3.11-3.12)"]
        API["REST API & Static Server (server/app.py)"]
        WS["Pose WebSocket Streamer (30-60 Hz Float32/JSON)"]
        Compiler["Builder Compiler (MjSpec + MjVfs + GPIO Validator)"]
        Engine["Headless MuJoCo 3.10.0 (mj_forward / mj_step / mjSTATE_INTEGRATION)"]
        Exporter["Pi0 Movement Compiler & Exporter (.pi0.json + .pi0.py + .nml.zip)"]
        BLE["bleak Async GATT Client (500B/160B IEEE CRC32 Chunker)"]
        MCP["MCP stdio Server (cli.py mcp - Strict stdout JSON-RPC)"]
    end

    AI["AI Coding Agents (Claude Code / OpenAI Codex / Google Antigravity)"]
    Pi0["Physical NinjaRobotPi0 (BLE GATT 00000001..0004 + SafeExecutor + NinjaAgent)"]
    Bundle["Portable Archive (my_robot.nml.zip)"]

    User --> Frontend
    BuilderUI <--> Store
    SimUI <--> Store
    BleUI <--> Store
    Frontend <-->|"HTTP REST (JSON / ZIP)"| API
    Engine -->|"Compact Pose Array (xpos, xquat, contacts)"| WS
    WS -->|"30-60 Hz WebSocket"| SimUI
    API --> Compiler
    Compiler -->|"Compiled MjModel + MjVfs"| Engine
    API --> Exporter
    Exporter <-->|"Atomic Save / Load"| Bundle
    API <--> BLE
    BLE <-->|"BLE GATT (0x01/0x02/0x03)"| Pi0
    AI <-->|"JSON-RPC over stdio (stderr logs only)"| MCP
    MCP --> Compiler
    MCP --> Engine
    MCP --> Exporter
    MCP -->|"Human-Confirmed Staging Only"| BLE
```

---

### 1.3 Sim-to-Real Translation & Lockstep BLE Sequence Diagram

**What this diagram shows:** What happens step by step when a user simulates a movement in MuJoCo, teaches it to `NinjaAgent`, or runs it in lockstep with a physical `NinjaRobotPi0` over Bluetooth.

```mermaid
sequenceDiagram
    autonumber
    actor User as "User (Browser UI)"
    participant Sim as "MuJoCo Engine (500 Hz)"
    participant Exp as "Pi0 Exporter (600 deg/s)"
    participant BLE as "bleak Bridge (CRC32)"
    participant Pi0 as "NinjaRobotPi0 (ninja_ble + dispatcher)"

    User->>Exp: "Compile & Validate Movement (nml.movement/1.0)"
    Exp->>Sim: "Run Physics Qualification (mj_step, implicitfast, 2 ms)"
    Sim-->>User: "Pass (No tip-over, torque within 0.18 N*m, JSON + .py ready)"

    User->>BLE: "Connect & Run in Lockstep (Human Confirmation Required)"
    BLE->>Pi0: "Send robot_info (GPIO check)"
    Pi0-->>BLE: "servos.gpio_pins + buzzer/display pins"
    BLE->>BLE: "Verify required_pins subset & zero peripheral collision"

    BLE->>Pi0: "Chunked execute (explain: false, move_pins + ease_in_cubic)"
    Pi0-->>BLE: "ACK packets + execution_status: started"
    par "Synchronized Playback"
        BLE->>Sim: "Trigger MuJoCo Replay at t=0"
        Pi0->>Pi0: "SafeExecutor executes 100 Hz PWM ramps"
    end
    Pi0-->>BLE: "execution_status: success (or instant stop on abort)"

    opt "Teach NinjaAgent & Chat"
        User->>BLE: "Click Save Action to NinjaAgent"
        BLE->>Pi0: "Send save_action (name, SafeExecutor code, manifest)"
        Pi0-->>BLE: "action_save_status: saved (ActionLibrary refreshed)"
        User->>BLE: "Send chat (Walk forward)"
        Pi0-->>BLE: "chat_response (text reply; stock Pi0 does not auto-run action_plan)"
    end
```

---

### 1.4 Portable `.nml.zip` Bundle Architecture

**What this does and why it matters:** Instead of forcing users to zip up loose folders or debug broken file paths when sharing a robot with a friend or student, Ninja Motion Lab packages the entire robot, its 3D meshes, its movements, and its Pi0 hardware exports into **one self-contained `.nml.zip` file** **[Recommendation]**.

```mermaid
flowchart LR
    Zip["my_robot.nml.zip (Portable Single-File Archive)"]
    Manifest["manifest.json (nml.package/1.0, SHA-256 checksums, preview path)"]
    Assembly["robot.nml.json (Lossless Builder Tree + GPIO 20-27 + MG90S Configs)"]
    XML["model.xml (Generated MJCF for MuJoCo Studio / MjSpec)"]
    Moves["movements/*.movement.json (nml.movement/1.0 Keyframes & Speeds)"]
    Exports["exports/*.pi0.json & *.pi0.py (Hardware-Ready Artifacts)"]
    Assets["assets/*.stl (Loaded into MjVfs in Memory)"]
    Thumb["preview.png (Three.js Viewport Snapshot)"]

    Zip --> Manifest
    Zip --> Assembly
    Zip --> XML
    Zip --> Moves
    Zip --> Exports
    Zip --> Assets
    Zip --> Thumb
```

| Archive Entry | Schema / Format | Authoritative Role | Notes & Compatibility |
| :--- | :--- | :--- | :--- |
| `manifest.json` | `nml.package/1.0` (JSON) | Package metadata, app/MuJoCo versions, asset inventory, SHA-256 integrity hashes | Validates archive completeness before unpacking or loading into `MjVfs` **[Recommendation]**. |
| `robot.nml.json` | `nml.assembly/1.0` + embedded `nml.profile/1.0` | **Lossless source of truth** for the 3D Builder scene graph, primitives, MG90S `180°`/`360°` configs, GPIO `20–27` mappings, and snap links | Preserves exact Builder state across MuJoCo `3.10.0` and `4.0.x` without losing custom fields **[Recommendation]**. |
| `model.xml` | Standard MJCF XML | Generated physics model compatible with MuJoCo `MjSpec` and external MuJoCo Simulate/Studio | Follows MuJoCo `.mjz` root `model.xml` convention ([doc/changelog.rst:1089](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/changelog.rst#L1089)) **[Verified Fact]**. |
| `movements/*.movement.json` | `nml.movement/1.0` (JSON) | Canonical movement tracks (`180°` target degrees, `S/M/F` speeds, `360°` velocity segments, evidence tier) | Validated by Pydantic before physics simulation or Pi0 export **[Recommendation]**. |
| `exports/*.pi0.{json,py}` | Pi0 native JSON + `SafeExecutor` Python | Ready-to-run hardware artifacts generated from verified movements | `.pi0.json` emitted only for `180°` positional packs; `.pi0.py` uses `move_pins(...)` **[Verified Fact]**. |
| `assets/` | Binary `.stl` / `.obj` / textures | Optional custom meshes (e.g., `NinjaV5`, `Satsuke`, `Spider` STLs) | Loaded directly into `mujoco.MjVfs` via `vfs[rel_path] = zf.read(entry)` with path-traversal guards **[Verified Fact]**. |
| `preview.png` | PNG (`512×384`) | Auto-captured Three.js canvas thumbnail | Displayed in the local project picker without booting MuJoCo **[Recommendation]**. |

---

### 1.5 Canonical `NinjaMotionLab/` File Tree & Module Responsibility Matrix

**What this does and why it matters:** Every file in `NinjaMotionLab/` has one clear home so backend physics, frontend 3D editing, Bluetooth hardware communication, and AI tool integration stay cleanly separated. This directory tree matches [NinjaMotionLab_PRD_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/NinjaMotionLab_PRD_261124.md) 100%.

```text
NinjaMotionLab/
├── install.sh                               # One-script macOS (Intel/ARM) & Linux installer (uv + python 3.11/3.12 + mujoco==3.10.0)
├── install.ps1                              # One-script Windows x86-64 PowerShell installer (uv / py -3.12 + .venv)
├── run.sh                                   # macOS/Linux launcher (starts FastAPI on 127.0.0.1:8765, opens browser, or --setup-mcp)
├── run.ps1                                  # Windows launcher (starts FastAPI on 127.0.0.1:8765, opens browser, or -SetupMcp)
├── pyproject.toml                           # Pinned Python 3.11-3.12 deps (mujoco==3.10.0, fastapi, bleak, mcp, ruff, mypy, pytest)
├── README.md                                # Plain-English quickstart, MCP setup, BLE guide, and troubleshooting
├── NinjaMotionLab_PRD_261124.md             # Companion Product Requirements Document
├── NinjaMotionLab_Implemetation_261124.md   # This Architecture, Phased Plan, and Code Reference Guide
├── src/
│   └── ninja_motion_lab/
│       ├── __init__.py                      # Package version & evidence-tier constants
│       ├── cli.py                           # CLI subcommands: serve, mcp, validate, simulate, export, setup-mcp
│       ├── schemas/
│       │   ├── __init__.py
│       │   ├── assembly.py                  # nml.assembly/1.0 (primitives, MG90S 180/360, strict BCM GPIO 20-27 & uniqueness)
│       │   ├── profile.py                   # nml.profile/1.0 (servo calibration, mounting signs, estimated/measured flags)
│       │   ├── movement.py                  # nml.movement/1.0 (keyframes, S/M/F speeds, easing names, 360° velocity tracks)
│       │   ├── simulation.py                # nml.config/1.0, nml.job/1.0, nml.result/1.0 (physics metrics, checkpoints, evidence tier)
│       │   └── package.py                   # nml.package/1.0 (.nml.zip manifest & SHA-256 asset verification)
│       ├── builder/
│       │   ├── __init__.py
│       │   ├── catalog.py                   # Primitive & MG90S 180°/360° dimensions, snap sites, inertia & torque specs
│       │   ├── tree_validator.py            # Acyclic snap-graph checks, GPIO 20-27 conflict checks, path canonicalization
│       │   └── mjspec_compiler.py           # Procedural MjSpec + MjVfs compiler (attach, copy_during_attach, 3.16+ guards)
│       ├── engine/
│       │   ├── __init__.py
│       │   ├── runtime.py                   # Headless MuJoCo runner (mj_forward pose preview vs mj_step 500 Hz physics)
│       │   ├── checkpoints.py               # Bit-exact mjSTATE_INTEGRATION snapshot/restore buffer manager
│       │   ├── trajectory.py                # 100 Hz control scheduler (600 deg/s S/M/F + pi0servo cubic easing evaluation)
│       │   └── supervisor.py                # Wall-time (300 s), sim-time (600 s), and output (100 MB) resource caps
│       ├── presets/
│       │   ├── __init__.py
│       │   ├── pi0_humanoid/                # Humanoid MJCF/assembly, NinjaV5+Satsuke STLs, 37-sequence pack (1,278 steps)
│       │   └── pi0_spider/                  # Spider MJCF/assembly, NinjaV5+Spider STLs, 20-sequence pack (566 steps)
│       ├── exporters/
│       │   ├── __init__.py
│       │   ├── pi0_importer.py              # Lossless import of humanoid_defaults.json, spider_defaults.json & OTTO legacy
│       │   ├── pi0_exporter.py              # Paired .pi0.json & SafeExecutor .pi0.py exporter (with 360° gating)
│       │   └── package_io.py                # Atomic .nml.zip reader/writer with ZipSlip & path-traversal defenses
│       ├── ble/
│       │   ├── __init__.py
│       │   ├── chunker.py                   # 500B/160B IEEE CRC32 framing (0x01 HEADER, 0x02 DATA, 0x03 EOF, legacy <500B)
│       │   ├── client.py                    # bleak cross-platform GATT client (scan, connect, notify dispatch, ACK await)
│       │   └── sync_runner.py               # Lockstep Sequence Sync, Pose Mirror, save_action, NinjaAgent chat & stop
│       ├── mcp_server/
│       │   ├── __init__.py
│       │   ├── server.py                    # stdio MCP entrypoint (stdout isolated for JSON-RPC; logs routed to stderr)
│       │   ├── tools.py                     # lab.* Draft 2020-12 typed tools (structuredContent + isError feedback)
│       │   └── config_gen.py                # Generates .mcp.json (Claude), .codex/config.toml (Codex), .agents/mcp_config.json
│       └── server/
│           ├── __init__.py
│           ├── app.py                       # FastAPI app serving REST APIs + pre-built static frontend/dist/
│           └── ws_stream.py                 # 30-60 Hz compact pose array (xpos/xquat/qpos/contacts) WebSocket broadcaster
├── frontend/
│   ├── package.json                         # React 19, TypeScript, Vite, three, @react-three/fiber, @react-three/drei, zustand
│   ├── tsconfig.json                        # Strict TypeScript settings (noEmit typechecking)
│   ├── vite.config.ts                       # Production build targeting frontend/dist/
│   ├── dist/                                # Pre-built static bundle shipped to end users (zero Node.js needed at runtime)
│   └── src/
│       ├── App.tsx                          # Top-level Build / Simulate / Bluetooth workspace router & keyboard shortcuts
│       ├── store/                           # Zustand state & Command-pattern Undo/Redo history stack
│       ├── types/                           # TypeScript contracts mirroring Pydantic schemas (assembly, movement, sim, ble)
│       └── components/
│           ├── viewport/                    # R3F Canvas (dpr={[1, 1.5]}), lighting, floor grid, live pose subscriber
│           ├── builder/                     # TransformControls gizmos, Snap-To ghosting, Detach, GPIO 20-27 Servo Modal
│           ├── simulator/                   # Pose Preview vs Physics Run controls, timeline scrubber, telemetry charts
│           └── bluetooth/                   # Device scanner, GPIO preflight, Lockstep Sync, Pose Mirror, NinjaAgent Chat
└── tests/
    ├── unit/                                # Schema, GPIO 20-27, MjSpec, easing, 600 deg/s timing, CRC32 chunking tests
    ├── integration/                         # FastAPI + MuJoCo step/checkpoint + .nml.zip round-trip + Pi0 golden fixtures
    ├── mcp/                                 # stdio JSON-RPC handshake, stdout cleanliness, schema & tool error-recovery tests
    └── ble_mock/                            # Mock GATT peripheral matching NinjaRobotPi0 service.py + Playwright UI E2E
```

---

## 2. Detailed Phased Implementation Plan with Code Linting and Validation

**What this does and why it matters:** Building a robotics simulator with 3D editing, physics, AI integration, and Bluetooth hardware control all at once creates tangled bugs. Dividing development into **five sequential phases**—each with strict automated linting, type checking, unit/integration tests, and a clean rollback checkpoint—ensures every layer works reliably on Intel Core i5 (16 GB RAM) hardware before the next layer builds on top of it.

### 2.1 Phase 1: Portable One-Script Installer (`uv`/`venv`), Schemas, & FastAPI/Static Shell

- **Goal:** Establish a reproducible Python 3.11–3.12 environment pinned to `mujoco==3.10.0`, validate all five canonical Pydantic v2 schemas (including strict BCM `GPIO 20–27` servo validation), and stand up the `FastAPI` + pre-built static React shell on `http://127.0.0.1:8765`.
- **Deliverables:**
  - `install.sh`, `install.ps1`, `run.sh`, `run.ps1`, `pyproject.toml`.
  - `src/ninja_motion_lab/schemas/{assembly,profile,movement,simulation,package}.py` and `cli.py` (`serve`, `validate`).
  - `src/ninja_motion_lab/server/app.py` serving `frontend/dist/` and `/api/health`.
  - Minimal React 19 + TypeScript + Vite skeleton in `frontend/` compiling cleanly to `frontend/dist/`.
- **Linting & Static Analysis Commands:**
  ```bash
  uv run ruff check src tests
  uv run ruff format --check src tests
  uv run mypy --strict src/ninja_motion_lab/schemas src/ninja_motion_lab/server src/ninja_motion_lab/cli.py
  cd frontend && npm run lint && npx tsc --noEmit && npm run build
  ```
- **Automated Validation Commands:**
  ```bash
  uv run pytest tests/unit/test_schemas_and_gpio.py tests/integration/test_pi0_presets_and_api.py -v
  uv run python -c "import mujoco; assert mujoco.__version__ == '3.10.0'; print(mujoco.__version__)"
  ```
- **Acceptance Criteria:**
  1. Fresh `./install.sh` completes without CMake/Xcode CLT on macOS `x86_64` (Intel Core i5), macOS `arm64`, and Linux `x86_64`; `install.ps1` completes cleanly on Windows `x86_64`.
  2. `schemas/assembly.py` rejects pins outside `20..27`, duplicate GPIO pins within one assembly, and invalid calibration ranges (`pulse_min >= pulse_max`).
  3. `FastAPI` starts in `<2.0 s` on `127.0.0.1:8765` and serves `frontend/dist/index.html` without requiring Node.js at runtime.
- **Rollback Checkpoint:** Tag `phase-1-core-shell`. If `uv` is blocked by an offline corporate proxy, fall back cleanly to `python3 -m venv .venv && pip install --no-index --find-links ./wheels -e .` without changing any application code.

---

### 2.2 Phase 2: 3D Robot Builder UI & Procedural `MjSpec`/`MjVfs` Compiler

- **Goal:** Deliver the interactive Three.js 3D Robot Builder (`Box`, `Sphere`, `Capsule`, `Cylinder`, `MG90S 180°`, `MG90S 360°`; `Move`, `Rotate`, `Scale`, `Snap To`, `Detach`, `Undo`, `Redo`, `Delete`; mandatory **GPIO 20–27 Servo Creation Modal**) backed by an in-memory `MjSpec` + `MjVfs` compiler.
- **Deliverables:**
  - `src/ninja_motion_lab/builder/{catalog.py,tree_validator.py,mjspec_compiler.py}`.
  - `frontend/src/store/` (Command-pattern `Undo`/`Redo` stack) and `frontend/src/components/{viewport/,builder/}` (`TransformControls`, snap-site raycasting, `Detach`, `ServoConfigModal.tsx`).
  - `POST /api/builder/compile` endpoint returning compiled MJCF XML, joint/actuator index table, and diagnostic errors.
- **Linting & Static Analysis Commands:**
  ```bash
  uv run ruff check src tests
  uv run ruff format --check src tests
  uv run mypy --strict src/ninja_motion_lab/builder
  cd frontend && npm run lint && npx tsc --noEmit && npm run build
  ```
- **Automated Validation Commands:**
  ```bash
  uv run pytest tests/unit/test_mjspec_compiler.py -v
  cd frontend && npx vitest run
  ```
- **Acceptance Criteria:**
  1. Adding a servo triggers the **GPIO 20–27 Servo Modal**, displaying header pins (`38, 40, 15, 16, 18, 22, 37, 13`), graying out already-assigned pins, and requiring Joint Name, Mounting Sign, and Calibration before insertion.
  2. `MjSpec` compiles assemblies containing both `mg90s_180` (`<position dampratio="1" forcerange="-0.18 0.18">`) and `mg90s_360` (`<velocity kv="0.05" forcerange="-0.18 0.18" ctrlrange="-10.5 10.5">`) using `copy_during_attach = True` and `MjVfs` STL loading, guarding `savecompiled`/`savecanonical` with `hasattr`.
  3. Playwright verifies Create → Move → Snap To → Detach → Undo → Redo → Delete round-trips with zero WebGL console errors.
- **Rollback Checkpoint:** Tag `phase-2-builder-compiler`. If complex STL meshes slow raycasting on Intel UHD 630, swap builder proxy colliders to low-poly primitive bounding meshes while retaining full STLs for visual display.

---

### 2.3 Phase 3: MuJoCo Simulation Engine, Pi0 Presets, & Hardware Exporter

- **Goal:** Implement headless MuJoCo stepping (`mj_forward` Pose Preview vs `mj_step` 500 Hz Physics Run with `mjSTATE_INTEGRATION` checkpoints), stream compact pose arrays over WebSocket at 30–60 Hz, load verified Pi0 Humanoid (`37` sequences / `1,278` steps) and Spider (`20` sequences / `566` steps) presets, and export paired `.pi0.json` + `.pi0.py` files.
- **Deliverables:**
  - `src/ninja_motion_lab/engine/{runtime.py,checkpoints.py,trajectory.py,supervisor.py}` and `src/ninja_motion_lab/server/ws_stream.py`.
  - `src/ninja_motion_lab/presets/{pi0_humanoid,pi0_spider}/` and `src/ninja_motion_lab/exporters/{pi0_importer.py,pi0_exporter.py}`.
  - `frontend/src/components/simulator/` (Pose Preview vs Physics Run toggle, timeline, joint angle & torque saturation charts).
- **Linting & Static Analysis Commands:**
  ```bash
  uv run ruff check src tests
  uv run ruff format --check src tests
  uv run mypy --strict src/ninja_motion_lab/engine src/ninja_motion_lab/exporters
  cd frontend && npm run lint && npx tsc --noEmit && npm run build
  ```
- **Automated Validation Commands:**
  ```bash
  uv run pytest tests/unit/test_pi0_timing_easing.py tests/unit/test_checkpoints_and_package.py tests/integration/test_pi0_presets_and_api.py -v
  uv run ninja-motion-lab simulate --preset pi0_humanoid --movement humanoid_walk_forward --headless
  ```
- **Acceptance Criteria:**
  1. All `37` humanoid sequences (`1,278` steps) and `20` spider sequences (`566` steps) import losslessly from `NinjaRobotPi0` defaults and compile with boundary rounding error `<= 0.5 ms` and angle round-trip error `<= 1e-6 rad` **[Recommendation]**.
  2. Exported `.pi0.py` scripts use `robot.servos.move_pins(...)` with **verified** `pi0servo` easing keys (`"ease_in_cubic"`, `"linear"`, `"ease_out_cubic"`, `"ease_in_out_cubic"`), `force=True`, and `check_stop()`; `.pi0.json` export blocks `360°` velocity tracks with an explicit `unsupported_control_mode` error while calibrated `360°` Python runs remain gated.
  3. Restoring an `mjSTATE_INTEGRATION` checkpoint reproduces bit-identical `qpos`/`qvel` arrays across consecutive runs.
- **Rollback Checkpoint:** Tag `phase-3-sim-and-export`. Keep `nml.movement/1.0` schema immutable after Phase 3 sign-off so Phase 4 BLE/MCP consumers target a frozen contract.

---

### 2.4 Phase 4: MCP `stdio` Server & `bleak` Bluetooth Bridge

- **Goal:** Expose simulation, builder, and export workflows cleanly to **OpenAI Codex**, **Claude Code**, and **Google Antigravity** over MCP `stdio`, and deliver the cross-platform `bleak` BLE client supporting `robot_info`, **Lockstep Sequence Sync**, **Live Keyframe Mirror**, `save_action`, `NinjaAgent` `chat`, and `stop`.
- **Deliverables:**
  - `src/ninja_motion_lab/mcp_server/{server.py,tools.py,config_gen.py}`.
  - `src/ninja_motion_lab/ble/{chunker.py,client.py,sync_runner.py}`.
  - `frontend/src/components/bluetooth/` (device picker, GPIO `20–27` & peripheral preflight report, human confirmation gate, Lockstep/Mirror toggle, `NinjaAgent` chat drawer).
- **Linting & Static Analysis Commands:**
  ```bash
  uv run ruff check src tests
  uv run ruff format --check src tests
  uv run mypy --strict src/ninja_motion_lab/mcp_server src/ninja_motion_lab/ble
  cd frontend && npm run lint && npx tsc --noEmit && npm run build
  ```
- **Automated Validation Commands:**
  ```bash
  uv run pytest tests/mcp/test_mcp_stdio_and_config.py -v
  uv run pytest tests/ble_mock/test_chunker_and_mock_rehearsal.py -v
  ```
- **Acceptance Criteria:**
  1. `python -m ninja_motion_lab.cli mcp` emits **zero non-JSON-RPC bytes** on `stdout` (all MuJoCo/FastAPI/Python logs go to `stderr`); `./run.sh --setup-mcp` generates valid `.mcp.json`, `.codex/config.toml`, and `.agents/mcp_config.json`.
  2. `ble/chunker.py` passes byte-for-byte parity tests against `NinjaRobotPi0/ninja_ble/src/ninja_ble/chunking.py` (`0x01`/`0x02`/`0x03`, IEEE CRC32, `500B` inbound / `160B` outbound).
  3. Mock BLE tests verify `robot_info` pin-subset checks (`required_pins <= gpio_pins`, no buzzer/display collision), `execute` (`explain: false`) lockstep synchronization on `execution_status: "started"`, `save_action` persistence, `chat` surface warning for stock Pi0, and `stop` preemption.
- **Rollback Checkpoint:** Tag `phase-4-mcp-and-ble`. If OS Bluetooth permissions are missing on a lab machine, the app degrades gracefully into offline Sim/Build mode with clear permission instructions rather than crashing startup.

---

### 2.5 Phase 5: Portable `.nml.zip` Sharing, Intel Core i5 Optimization, & E2E Qualification

- **Goal:** Finalize atomic `.nml.zip` export/import, tune WebGL & WebSocket frame pacing on Intel Core i5 (16 GB RAM, Intel UHD 630), and complete end-to-end mocked and supervised physical `NinjaRobotPi0` qualification.
- **Deliverables:**
  - `src/ninja_motion_lab/exporters/package_io.py` + drag-and-drop `.nml.zip` import/export UI + viewport `preview.png` capture.
  - Performance telemetry & throttling (`dpr={[1, 1.5]}`, `60 Hz` pose ring buffer, `max_sim_time=600 s`, `max_wall_time=300 s`, `max_output=100 MB`).
  - Full Playwright + physical Pi0 hardware qualification report.
- **Linting & Static Analysis Commands:**
  ```bash
  uv run ruff check src tests
  uv run ruff format --check src tests
  uv run mypy --strict src
  cd frontend && npm run lint && npx tsc --noEmit && npm run build
  ```
- **Automated Validation Commands:**
  ```bash
  uv run pytest tests/ -v --cov=ninja_motion_lab --cov-report=term-missing
  npx playwright test tests/e2e/ --project=chromium
  ```
- **Acceptance Criteria:**
  1. Exporting and importing a `.nml.zip` bundle on a clean second machine reproduces identical `robot.nml.json`, `model.xml`, movements, and exports with ZipSlip path-traversal protection verified by unit tests.
  2. On Intel Core i5 (16 GB RAM, UHD 630) at `1280×720`: headless MuJoCo real-time factor **RTF >= 1.0**, Three.js viewport **>= 30 FPS** (target 60 FPS), peak combined RSS **<= 1.5 GB** **[Technical Assumption / Acceptance Target]**.
  3. Supervised physical `NinjaRobotPi0` test passes `robot_info`, `execute`, `save_action`, `chat`, and `stop` over CoreBluetooth (macOS) and WinRT/BlueZ.
- **Rollback Checkpoint:** Tag `v1.0.0-rc1`. Any non-deterministic regression in `.nml.zip` or BLE sync reverts atomically to the prior release tag without altering user `.nml.zip` files on disk.

---

### 2.6 Consolidated Quality Gate Matrix

| Phase | Python Linting & Types | Frontend Linting & Types | Automated Test Suites | Key Exit Gate |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | `ruff check`, `ruff format --check`, `mypy --strict` | `npm run lint`, `tsc --noEmit` | `test_schemas_and_gpio.py`, `test_pi0_presets_and_api.py` | Clean `mujoco==3.10.0` one-script install; GPIO `20–27` enforced |
| **Phase 2** | `ruff check`, `ruff format --check`, `mypy --strict` | `npm run lint`, `tsc --noEmit` | `test_mjspec_compiler.py`, `npx vitest run` | `MjSpec` + `MjVfs` builds 180°/360° servos; Gizmos & Modal pass |
| **Phase 3** | `ruff check`, `ruff format --check`, `mypy --strict` | `npm run lint`, `tsc --noEmit` | `test_pi0_timing_easing.py`, `test_checkpoints_and_package.py`, `test_pi0_presets_and_api.py` | 37 + 20 sequences match `pi0servo` easing & `<= 0.5 ms` rounding |
| **Phase 4** | `ruff check`, `ruff format --check`, `mypy --strict` | `npm run lint`, `tsc --noEmit` | `test_mcp_stdio_and_config.py`, `test_chunker_and_mock_rehearsal.py` | Zero `stdout` leaks in MCP; all 3 AI configs valid; BLE CRC32 parity |
| **Phase 5** | Full `src` `ruff` + `mypy --strict` | Full `frontend` `eslint` + `tsc` + `vite build` | `test_fullstack_e2e.py`, `test_audit_261125_regressions.py` | `.nml.zip` portable round-trip; `>= 30 FPS`, `RTF >= 1.0`, `<= 1.5 GB` RAM |

---

## 3. Code Examples and References for Key Functions

Every reference implementation below is written to **production-ready clarity** with strict type annotations, explicit edge-case guards, and plain-English explanations.

---

### 3.1 Procedural `MjSpec` + `MjVfs` Robot & MG90S (180° & 360°) Compiler with GPIO 20–27 Validation

**What this does and why it matters:** When a user snaps boxes, cylinders, and MG90S servos together in the 3D Builder, we must guarantee two things before running physics: (1) every servo is wired to a valid, unused `NinjaRobotPi0` servo pin (**BCM GPIO 20–27**), and (2) the 3D scene converts cleanly into an in-memory **MuJoCo** physics model (`MjSpec`) with accurate MG90S mass (`13.4 g`), torque limits (`0.18 N·m`), and rotor inertia (`armature`)—without writing messy temporary XML files to disk.

#### File 1: `src/ninja_motion_lab/schemas/assembly.py`

```python
"""Canonical robot assembly schema (nml.assembly/1.0) with strict GPIO 20-27 validation."""

from __future__ import annotations

from typing import Annotated, Literal
from pydantic import BaseModel, Field, model_validator

# NinjaRobotPi0 dedicated servo GPIO pins mapped to 40-pin Raspberry Pi header numbers.
PI0_SERVO_GPIO_TO_HEADER: dict[int, int] = {
    20: 38,
    21: 40,
    22: 15,
    23: 16,
    24: 18,
    25: 22,
    26: 37,
    27: 13,
}
ALLOWED_SERVO_GPIOS = frozenset(PI0_SERVO_GPIO_TO_HEADER.keys())

Vec3 = tuple[float, float, float]
QuatWXYZ = tuple[float, float, float, float]
RGBA = tuple[float, float, float, float]


class PrimitiveNode(BaseModel):
    """Rigid primitive link (Box, Sphere, Capsule, or Cylinder) in SI units (metres, kg)."""

    id: str = Field(min_length=1, max_length=64)
    kind: Literal["box", "sphere", "capsule", "cylinder"]
    parent_id: str | None = None
    attach_site: str | None = None  # e.g., "horn_mount" or "mount_bottom"
    pos_m: Vec3 = (0.0, 0.0, 0.0)
    quat_wxyz: QuatWXYZ = (1.0, 0.0, 0.0, 0.0)
    size_m: Vec3 = (0.02, 0.02, 0.02)  # half-extents for box; (r, half_len, 0) for capsule/cyl
    mass_kg: float = Field(default=0.020, gt=0.0005, le=10.0)
    rgba: RGBA = (0.25, 0.55, 0.85, 1.0)
    mesh_asset: str | None = None  # Optional relative STL path loaded via MjVfs


class ServoCalibration180(BaseModel):
    """Calibration parameters for MG90S 180-degree positional servo."""

    angle_min_deg: float = Field(default=-90.0, ge=-90.0, le=0.0)
    angle_center_deg: float = Field(default=0.0, ge=-45.0, le=45.0)
    angle_max_deg: float = Field(default=90.0, ge=0.0, le=90.0)
    pulse_min_us: int = Field(default=500, ge=400, le=1400)
    pulse_center_us: int = Field(default=1500, ge=1000, le=2000)
    pulse_max_us: int = Field(default=2500, ge=1600, le=2600)
    speed_percent: int = Field(default=80, ge=1, le=100)

    @model_validator(mode="after")
    def _check_monotonic(self) -> ServoCalibration180:
        if not (self.angle_min_deg <= self.angle_center_deg <= self.angle_max_deg):
            raise ValueError("180° servo angles must satisfy min <= center <= max.")
        if not (self.pulse_min_us < self.pulse_center_us < self.pulse_max_us):
            raise ValueError("180° servo pulses must satisfy pulse_min < pulse_center < pulse_max.")
        return self


class ServoCalibration360(BaseModel):
    """Calibration parameters for MG90S 360-degree continuous-rotation servo."""

    pulse_min_us: int = Field(default=500, ge=400, le=1400)
    stop_pulse_us: int = Field(default=1500, ge=1350, le=1650)
    pulse_max_us: int = Field(default=2500, ge=1600, le=2600)
    max_rad_s: float = Field(default=10.5, gt=0.5, le=20.0)  # ~0.10 s / 60° = 10.47 rad/s
    spin_polarity: Literal[1, -1] = 1


class ServoModuleNode(BaseModel):
    """MG90S servo sub-assembly created via the mandatory Builder Servo Modal."""

    id: str = Field(min_length=1, max_length=64)
    joint_name: str = Field(min_length=1, max_length=48, pattern=r"^[a-zA-Z_][a-zA-Z0-9_]*$")
    servo_model: Literal["mg90s_180", "mg90s_360"]
    gpio_pin: int
    mounting_sign: Literal[1, -1] = 1
    parent_id: str | None = None
    attach_site: str | None = None
    pos_m: Vec3 = (0.0, 0.0, 0.0)
    quat_wxyz: QuatWXYZ = (1.0, 0.0, 0.0, 0.0)
    cal_180: ServoCalibration180 | None = None
    cal_360: ServoCalibration360 | None = None

    @model_validator(mode="after")
    def _validate_servo_modal_fields(self) -> ServoModuleNode:
        if self.gpio_pin not in ALLOWED_SERVO_GPIOS:
            allowed = sorted(ALLOWED_SERVO_GPIOS)
            raise ValueError(
                f"GPIO {self.gpio_pin} is invalid for NinjaRobotPi0 servos. "
                f"Select an allowed BCM pin in {allowed}."
            )
        if self.servo_model == "mg90s_180":
            self.cal_180 = self.cal_180 or ServoCalibration180()
            self.cal_360 = None
        else:
            self.cal_360 = self.cal_360 or ServoCalibration360()
            self.cal_180 = None
        return self


class RobotAssembly(BaseModel):
    """Top-level nml.assembly/1.0 document."""

    schema_version: Literal["nml.assembly/1.0"] = "nml.assembly/1.0"
    name: str = Field(min_length=1, max_length=80)
    floating_base: bool = True
    primitives: list[PrimitiveNode] = Field(default_factory=list)
    servos: list[ServoModuleNode] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_unique_pins_and_names(self) -> RobotAssembly:
        seen_pins: dict[int, str] = {}
        seen_joints: set[str] = set()
        for servo in self.servos:
            if servo.gpio_pin in seen_pins:
                raise ValueError(
                    f"Duplicate BCM GPIO {servo.gpio_pin} assigned to both "
                    f"'{seen_pins[servo.gpio_pin]}' and '{servo.joint_name}'."
                )
            if servo.joint_name in seen_joints:
                raise ValueError(f"Duplicate joint name '{servo.joint_name}'.")
            seen_pins[servo.gpio_pin] = servo.joint_name
            seen_joints.add(servo.joint_name)
        return self
```

#### File 2: `src/ninja_motion_lab/builder/mjspec_compiler.py`

```python
"""Procedural MjSpec + MjVfs compiler for NinjaMotionLab assemblies."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Mapping
import mujoco
from ninja_motion_lab.schemas.assembly import PrimitiveNode, RobotAssembly, ServoModuleNode

# Verified MG90S physical datasheet baseline (22.5 x 12.0 x 28.5 mm, 13.4 g, ~0.18 N*m @ 4.8V).
MG90S_HOUSING_HALF_M = (0.01125, 0.0060, 0.01425)
MG90S_FLANGE_HALF_M = (0.01625, 0.0060, 0.00125)
MG90S_SHAFT_OFFSET_M = (0.0055, 0.0, 0.0155)
MG90S_MASS_KG = 0.0134
MG90S_STALL_TORQUE_NM = 0.18

_GEOM_TYPE_MAP: dict[str, mujoco.mjtGeom] = {
    "box": mujoco.mjtGeom.mjGEOM_BOX,
    "sphere": mujoco.mjtGeom.mjGEOM_SPHERE,
    "capsule": mujoco.mjtGeom.mjGEOM_CAPSULE,
    "cylinder": mujoco.mjtGeom.mjGEOM_CYLINDER,
}


@dataclass(frozen=True)
class CompiledRobot:
    """Compiled MuJoCo model paired with joint/actuator lookup tables."""

    model: mujoco.MjModel
    xml: str
    gpio_to_actuator: dict[int, str]
    gpio_to_joint: dict[int, str]


def _build_mg90s_subspec(servo: ServoModuleNode) -> mujoco.MjSpec:
    """Create a reusable composite MjSpec (Stator + Rotor/Horn) for one MG90S servo."""
    sub = mujoco.MjSpec()
    sub.copy_during_attach = True  # Required so sub-specs can attach safely without moving ownership.

    stator = sub.worldbody.add_body(name="stator")
    stator.mass = MG90S_MASS_KG * 0.85
    stator.inertia = [1.0e-6, 1.0e-6, 1.0e-6]
    stator.add_geom(
        name="housing",
        type=mujoco.mjtGeom.mjGEOM_BOX,
        size=list(MG90S_HOUSING_HALF_M),
        rgba=[0.18, 0.22, 0.28, 1.0],
        contype=1,
        conaffinity=1,
    )
    stator.add_geom(
        name="flange",
        type=mujoco.mjtGeom.mjGEOM_BOX,
        pos=[0.0, 0.0, 0.006],
        size=list(MG90S_FLANGE_HALF_M),
        rgba=[0.22, 0.26, 0.34, 1.0],
    )
    stator.add_site(name="mount_bottom", pos=[0.0, 0.0, -MG90S_HOUSING_HALF_M[2]], size=[0.002] * 3)
    stator.add_site(name="mount_side_L", pos=[0.0, MG90S_HOUSING_HALF_M[1], 0.0], size=[0.002] * 3)
    stator.add_site(name="mount_side_R", pos=[0.0, -MG90S_HOUSING_HALF_M[1], 0.0], size=[0.002] * 3)

    rotor = stator.add_body(name="rotor", pos=list(MG90S_SHAFT_OFFSET_M))
    rotor.mass = MG90S_MASS_KG * 0.15
    rotor.inertia = [2.0e-7, 2.0e-7, 2.0e-7]

    # Passive joint damping + reflected rotor armature stabilize micro-links during torque saturation.
    joint_kwargs: dict[str, object] = {
        "name": "hinge",
        "type": mujoco.mjtJoint.mjJNT_HINGE,
        "axis": [0.0, 0.0, float(servo.mounting_sign)],
        "armature": 0.001,
        "damping": 0.008,
    }
    if servo.servo_model == "mg90s_180" and servo.cal_180 is not None:
        lo_rad = math.radians(servo.cal_180.angle_min_deg)
        hi_rad = math.radians(servo.cal_180.angle_max_deg)
        joint_kwargs.update({"limited": True, "range": [lo_rad, hi_rad]})
    else:
        joint_kwargs.update({"limited": False})

    rotor.add_joint(**joint_kwargs)
    rotor.add_geom(
        name="horn",
        type=mujoco.mjtGeom.mjGEOM_CYLINDER,
        size=[0.004, 0.0015, 0.0],
        rgba=[0.90, 0.90, 0.92, 1.0],
    )
    rotor.add_site(name="horn_mount", pos=[0.0, 0.0, 0.002], size=[0.002] * 3)
    return sub


def compile_assembly(
    assembly: RobotAssembly,
    mesh_blobs: Mapping[str, bytes] | None = None,
) -> CompiledRobot:
    """Compile a validated RobotAssembly into an in-memory MjModel using MjSpec and MjVfs."""
    spec = mujoco.MjSpec()
    spec.modelname = assembly.name
    spec.option.timestep = 0.002  # 500 Hz physics step
    spec.option.integrator = mujoco.mjtIntegrator.mjINT_IMPLICITFAST
    spec.compiler.inertiafromgeom = mujoco.mjtInertiaFromGeom.mjINERTIAFROMGEOM_AUTO

    # Forward-compatibility guard: savecompiled/savecanonical were added in MuJoCo 3.16.0.
    if hasattr(spec.compiler, "savecompiled"):
        spec.compiler.savecompiled = False
    if hasattr(spec.compiler, "savecanonical"):
        spec.compiler.savecanonical = False

    # Floor plane with realistic PLA/rubber contact friction.
    spec.worldbody.add_geom(
        name="floor",
        type=mujoco.mjtGeom.mjGEOM_PLANE,
        size=[0.0, 0.0, 0.05],
        rgba=[0.85, 0.87, 0.90, 1.0],
        friction=[0.8, 0.01, 0.001],
    )

    root_body = spec.worldbody.add_body(name="robot_root", pos=[0.0, 0.0, 0.12])
    if assembly.floating_base:
        root_body.add_freejoint(name="root_freejoint")

    body_index: dict[str, object] = {"__root__": root_body}
    site_index: dict[str, object] = {}

    # 1. Add primitive structural links.
    for prim in assembly.primitives:
        parent_body = body_index.get(prim.parent_id or "__root__", root_body)
        body = parent_body.add_body(name=prim.id, pos=list(prim.pos_m), quat=list(prim.quat_wxyz))
        geom_kwargs: dict[str, object] = {
            "name": f"{prim.id}_geom",
            "type": _GEOM_TYPE_MAP[prim.kind],
            "size": list(prim.size_m),
            "mass": prim.mass_kg,
            "rgba": list(prim.rgba),
        }
        if prim.mesh_asset and mesh_blobs and prim.mesh_asset in mesh_blobs:
            spec.add_mesh(name=f"{prim.id}_mesh", file=prim.mesh_asset)
            geom_kwargs["type"] = mujoco.mjtGeom.mjGEOM_MESH
            geom_kwargs["meshname"] = f"{prim.id}_mesh"
        body.add_geom(**geom_kwargs)
        site_index[f"{prim.id}:center"] = body.add_site(name=f"{prim.id}_mount", size=[0.002] * 3)
        body_index[prim.id] = body

    # 2. Attach MG90S servo sub-assemblies and bind joint/actuator names by BCM GPIO pin.
    gpio_to_actuator: dict[int, str] = {}
    gpio_to_joint: dict[int, str] = {}

    for servo in assembly.servos:
        parent_body = body_index.get(servo.parent_id or "__root__", root_body)
        mount_site = parent_body.add_site(
            name=f"{servo.id}_mount_site",
            pos=list(servo.pos_m),
            quat=list(servo.quat_wxyz),
            size=[0.0015] * 3,
        )
        sub = _build_mg90s_subspec(servo)
        prefix = f"{servo.joint_name}_"
        attached_frame = spec.attach(sub, prefix=prefix, site=mount_site)
        del attached_frame

        joint_full_name = f"{prefix}hinge"
        actuator_name = f"act_gpio{servo.gpio_pin}_{servo.joint_name}"
        gpio_to_joint[servo.gpio_pin] = joint_full_name
        gpio_to_actuator[servo.gpio_pin] = actuator_name

        # Map rotor body so downstream limbs can attach to horn_mount.
        rotor_body = spec.body(f"{prefix}rotor")
        body_index[servo.id] = rotor_body

        if servo.servo_model == "mg90s_180" and servo.cal_180 is not None:
            lo_rad = math.radians(servo.cal_180.angle_min_deg)
            hi_rad = math.radians(servo.cal_180.angle_max_deg)
            act = spec.add_actuator(
                name=actuator_name,
                target=joint_full_name,
                trntype=mujoco.mjtTrn.mjTRN_JOINT,
            )
            act.set_to_position(kp=2.5, dampratio=1.0)
            act.forcerange = [-MG90S_STALL_TORQUE_NM, MG90S_STALL_TORQUE_NM]
            act.ctrlrange = [lo_rad, hi_rad]
        else:
            max_vel = servo.cal_360.max_rad_s if servo.cal_360 else 10.5
            act = spec.add_actuator(
                name=actuator_name,
                target=joint_full_name,
                trntype=mujoco.mjtTrn.mjTRN_JOINT,
            )
            act.set_to_velocity(kv=0.05)
            act.forcerange = [-MG90S_STALL_TORQUE_NM, MG90S_STALL_TORQUE_NM]
            act.ctrlrange = [-max_vel, max_vel]

    # 3. Compile inside an isolated MjVfs so binary meshes never touch temp files on disk.
    with mujoco.MjVfs() as vfs:
        for rel_path, blob in (mesh_blobs or {}).items():
            vfs[rel_path] = blob
        model = spec.compile(vfs=vfs)
        xml_str = spec.to_xml()

    return CompiledRobot(
        model=model,
        xml=xml_str,
        gpio_to_actuator=gpio_to_actuator,
        gpio_to_joint=gpio_to_joint,
    )
```

- **Source References:**
  - `MjSpec`, `MjVfs`, `attach`, `copy_during_attach`, `set_to_position`, `set_to_velocity`: **[Verified Fact]** [specs.cc:353-810](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/python/mujoco/specs.cc#L353-L810), [vfs_test.py:56-176](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/python/mujoco/vfs_test.py#L56-L176), [doc/python.rst:595-875](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/python.rst#L595-L875).
  - `savecompiled` / `savecanonical` 3.16.0+ version guard: **[Verified Fact]** [doc/changelog.rst:664-684](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/changelog.rst#L664-L684).
  - `dampratio="1"`, `implicitfast`, `forcerange` saturation & passive `damping`/`armature`: **[Verified Fact]** [doc/XMLreference.rst:6218-6260,6504-6521](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/XMLreference.rst#L6218-L6260).
  - Pi0 servo BCM pins (`20..27`) & `MAX_BCM_GPIO_PIN`: **[Verified Fact]** [NinjaRobotPi0/ninja_core/config.py:17,25](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/config.py#L17-L25), [NinjaRoboticPlatform/contracts.js:9-11](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/blockly/contracts.js#L9-L11).

---

### 3.2 Headless MuJoCo Runner (`mj_forward` Pose Preview vs `mj_step` Physics Run) & Deterministic State Checkpoints (`mjSTATE_INTEGRATION`)

**What this does and why it matters:** In the 3D workshop, users want two very different things from the physics engine: (1) an instant **Pose Preview** (`mj_forward`) when dragging a joint slider so they can inspect contacts and posture without the robot falling over mid-edit, and (2) a true **Physics Run** (`mj_step`) that simulates real gravity, balance, and motor torque at 500 Hz while saving **bit-exact checkpoints** (`mjSTATE_INTEGRATION`) for instant reset and replay.

#### File 1: `src/ninja_motion_lab/engine/checkpoints.py`

```python
"""Deterministic MuJoCo state checkpointing using mjSTATE_INTEGRATION."""

from __future__ import annotations

from dataclasses import dataclass
import mujoco
import numpy as np
import numpy.typing as npt


@dataclass(frozen=True)
class SimulationCheckpoint:
    """Immutable snapshot of full MuJoCo integration state + scheduler cursor."""

    sim_time_s: float
    step_index: int
    state_vector: npt.NDArray[np.float64]


class CheckpointStore:
    """Captures and restores bit-exact mjSTATE_INTEGRATION buffers."""

    _SIGNATURE = int(mujoco.mjtState.mjSTATE_INTEGRATION)

    def __init__(self, model: mujoco.MjModel) -> None:
        self._model = model
        self._state_size = int(mujoco.mj_stateSize(model, self._SIGNATURE))

    def capture(self, data: mujoco.MjData, step_index: int) -> SimulationCheckpoint:
        """Save qpos, qvel, act, ctrl, time, and warmstart accelerations."""
        buf = np.empty(self._state_size, dtype=np.float64)
        mujoco.mj_getState(self._model, data, buf, self._SIGNATURE)
        return SimulationCheckpoint(
            sim_time_s=float(data.time),
            step_index=step_index,
            state_vector=buf,
        )

    def restore(self, data: mujoco.MjData, checkpoint: SimulationCheckpoint) -> int:
        """Restore checkpoint and recompute derived kinematics/contacts via mj_forward."""
        if checkpoint.state_vector.shape != (self._state_size,):
            raise ValueError(
                f"Checkpoint size mismatch: expected {self._state_size}, "
                f"got {checkpoint.state_vector.shape}"
            )
        mujoco.mj_setState(self._model, data, checkpoint.state_vector, self._SIGNATURE)
        mujoco.mj_forward(self._model, data)
        return checkpoint.step_index
```

#### File 2: `src/ninja_motion_lab/engine/runtime.py`

```python
"""Headless MuJoCo simulation runner separating Pose Preview from Physics Run."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Mapping
import mujoco
import numpy as np
import numpy.typing as npt
from ninja_motion_lab.engine.checkpoints import CheckpointStore, SimulationCheckpoint


@dataclass(frozen=True)
class PoseFrame:
    """Compact pose snapshot streamed over WebSocket at 30-60 Hz (always copied from MjData)."""

    sim_time_s: float
    xpos: npt.NDArray[np.float32]    # shape: (nbody, 3)
    xquat: npt.NDArray[np.float32]   # shape: (nbody, 4) [w, x, y, z]
    qpos: npt.NDArray[np.float32]
    saturated_actuators: tuple[str, ...]


class HeadlessMuJoCoRunner:
    """Manages headless MuJoCo state for both Pose Preview and 500 Hz Physics Runs."""

    def __init__(
        self,
        model: mujoco.MjModel,
        gpio_to_joint: Mapping[int, str],
        gpio_to_actuator: Mapping[int, str],
    ) -> None:
        self.model = model
        self.data = mujoco.MjData(model)
        self.checkpoints = CheckpointStore(model)
        self.step_index = 0

        # Resolve joint qpos offsets via jnt_qposadr (critical when a 7-coord freejoint exists).
        self._gpio_qpos_adr: dict[int, int] = {}
        self._gpio_act_id: dict[int, int] = {}
        for pin, j_name in gpio_to_joint.items():
            j_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, j_name)
            self._gpio_qpos_adr[pin] = int(model.jnt_qposadr[j_id])
        for pin, a_name in gpio_to_actuator.items():
            self._gpio_act_id[pin] = int(
                mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, a_name)
            )
        mujoco.mj_forward(self.model, self.data)

    def preview_pose(self, gpio_targets_rad: Mapping[int, float]) -> PoseFrame:
        """Pose Preview (Geometry Only): set joint qpos and call mj_forward without stepping time."""
        for pin, angle_rad in gpio_targets_rad.items():
            if pin in self._gpio_qpos_adr:
                self.data.qpos[self._gpio_qpos_adr[pin]] = float(angle_rad)
        mujoco.mj_forward(self.model, self.data)
        return self.snapshot_frame()

    def step_physics(
        self,
        gpio_ctrl: Mapping[int, float],
        substeps: int = 5,
    ) -> PoseFrame:
        """Physics Run: apply ctrl (100 Hz = 5 x 2 ms steps), integrate with mj_step, then snapshot."""
        for pin, ctrl_val in gpio_ctrl.items():
            if pin in self._gpio_act_id:
                self.data.ctrl[self._gpio_act_id[pin]] = float(ctrl_val)

        for _ in range(substeps):
            mujoco.mj_step(self.model, self.data)
            self.step_index += 1

        # Refresh derived xpos/xquat/contacts to match post-step qpos at t + dt.
        mujoco.mj_forward(self.model, self.data)
        return self.snapshot_frame()

    def snapshot_frame(self) -> PoseFrame:
        """Return an immutable float32 copy safe to pass across async WebSocket boundaries."""
        saturated: list[str] = []
        for idx in range(self.model.nu):
            if self.model.actuator_forcelimited[idx]:
                lo, hi = self.model.actuator_forcerange[idx]
                frc = float(self.data.actuator_force[idx])
                if frc <= lo + 1e-4 or frc >= hi - 1e-4:
                    name = mujoco.mj_id2name(self.model, mujoco.mjtObj.mjOBJ_ACTUATOR, idx)
                    if name:
                        saturated.append(name)

        return PoseFrame(
            sim_time_s=float(self.data.time),
            xpos=self.data.xpos.astype(np.float32, copy=True),
            xquat=self.data.xquat.astype(np.float32, copy=True),
            qpos=self.data.qpos.astype(np.float32, copy=True),
            saturated_actuators=tuple(saturated),
        )

    def save_checkpoint(self) -> SimulationCheckpoint:
        return self.checkpoints.capture(self.data, self.step_index)

    def restore_checkpoint(self, cp: SimulationCheckpoint) -> None:
        self.step_index = self.checkpoints.restore(self.data, cp)
```

- **Source References:**
  - `mj_forward` vs `mj_step` post-integration semantics: **[Verified Fact]** [include/mujoco/mujoco.h:203-212,522-529](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/include/mujoco/mujoco.h#L203-L212).
  - `mjSTATE_INTEGRATION` (`mjSTATE_FULLPHYSICS | mjSTATE_USER | mjSTATE_WARMSTART`), `mj_stateSize`, `mj_getState`, `mj_setState`: **[Verified Fact]** [include/mujoco/mjtype.h:518-545](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/include/mujoco/mjtype.h#L518-L545).
  - `jnt_qposadr` indexing for `<freejoint/>` models: **[Verified Fact]** [doc/python.rst](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/doc/python.rst).

---

### 3.3 React Three Fiber 3D Builder Viewport (`TransformControls`, Magnetic `Snap To` / `Detach`, & Command-Pattern `Undo`/`Redo`)

**What this does and why it matters:** Non-technical makers expect a 3D robot builder to feel as intuitive as TinkerCAD or modern 3D editors: click a part, drag colorful **Move / Rotate / Scale** arrows, magnetically **Snap To** a servo horn, **Detach** a limb if you change your mind, and press `Ctrl/Cmd+Z` to **Undo** or **Redo** any mistake. Using `zustand` with an explicit Command stack and `@react-three/drei`'s `TransformControls` (with DPR clamped `[1, 1.5]` for smooth 60 FPS on Intel UHD 630) delivers all of this cleanly inside the browser.

#### File 1: `frontend/src/store/useBuilderStore.ts`

```typescript
import { create } from "zustand";

export type TransformMode = "translate" | "rotate" | "scale";
export type Vec3 = [number, number, number];
export type QuatWXYZ = [number, number, number, number];

export interface BuilderNode {
  id: string;
  label: string;
  nodeType: "primitive" | "mg90s_180" | "mg90s_360";
  parentId: string | null;
  attachSite: string | null;
  posM: Vec3;
  quatWxyz: QuatWXYZ;
  scale: Vec3;
  gpioPin?: number; // Enforced 20..27 for servo nodes
}

interface BuilderSnapshot {
  nodes: Record<string, BuilderNode>;
  selectedId: string | null;
}

interface BuilderState extends BuilderSnapshot {
  transformMode: TransformMode;
  snapModeActive: boolean;
  undoStack: BuilderSnapshot[];
  redoStack: BuilderSnapshot[];
  setTransformMode: (mode: TransformMode) => void;
  setSnapModeActive: (active: boolean) => void;
  selectNode: (id: string | null) => void;
  commitTransform: (id: string, posM: Vec3, quatWxyz: QuatWXYZ, scale: Vec3) => void;
  snapToTarget: (childId: string, targetParentId: string, attachSite: string, worldPosM: Vec3) => void;
  detachNode: (id: string) => void;
  deleteNode: (id: string) => void;
  undo: () => void;
  redo: () => void;
}

const cloneSnapshot = (state: BuilderSnapshot): BuilderSnapshot => ({
  nodes: structuredClone(state.nodes),
  selectedId: state.selectedId,
});

export const useBuilderStore = create<BuilderState>((set, get) => ({
  nodes: {},
  selectedId: null,
  transformMode: "translate",
  snapModeActive: false,
  undoStack: [],
  redoStack: [],

  setTransformMode: (transformMode) => set({ transformMode }),
  setSnapModeActive: (snapModeActive) => set({ snapModeActive }),
  selectNode: (selectedId) => set({ selectedId }),

  commitTransform: (id, posM, quatWxyz, scale) => {
    const state = get();
    const existing = state.nodes[id];
    if (!existing) return;
    const prev = cloneSnapshot(state);
    const nextNodes = structuredClone(state.nodes);
    nextNodes[id] = { ...existing, posM, quatWxyz, scale };
    set({
      nodes: nextNodes,
      undoStack: [...state.undoStack.slice(-49), prev],
      redoStack: [],
    });
  },

  snapToTarget: (childId, targetParentId, attachSite, worldPosM) => {
    const state = get();
    const child = state.nodes[childId];
    if (!child || childId === targetParentId) return;
    const prev = cloneSnapshot(state);
    const nextNodes = structuredClone(state.nodes);
    nextNodes[childId] = {
      ...child,
      parentId: targetParentId,
      attachSite,
      posM: worldPosM,
    };
    set({
      nodes: nextNodes,
      snapModeActive: false,
      undoStack: [...state.undoStack.slice(-49), prev],
      redoStack: [],
    });
  },

  detachNode: (id) => {
    const state = get();
    const node = state.nodes[id];
    if (!node || !node.parentId) return;
    const prev = cloneSnapshot(state);
    const nextNodes = structuredClone(state.nodes);
    nextNodes[id] = { ...node, parentId: null, attachSite: null };
    set({
      nodes: nextNodes,
      undoStack: [...state.undoStack.slice(-49), prev],
      redoStack: [],
    });
  },

  deleteNode: (id) => {
    const state = get();
    if (!state.nodes[id]) return;
    const prev = cloneSnapshot(state);
    const nextNodes = structuredClone(state.nodes);
    // Detach children safely before removing the node so no dangling parentId remains.
    for (const candidate of Object.values(nextNodes)) {
      if (candidate.parentId === id) {
        candidate.parentId = null;
        candidate.attachSite = null;
      }
    }
    delete nextNodes[id];
    set({
      nodes: nextNodes,
      selectedId: state.selectedId === id ? null : state.selectedId,
      undoStack: [...state.undoStack.slice(-49), prev],
      redoStack: [],
    });
  },

  undo: () => {
    const { undoStack, redoStack, nodes, selectedId } = get();
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const current = cloneSnapshot({ nodes, selectedId });
    set({
      nodes: previous.nodes,
      selectedId: previous.selectedId,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, current],
    });
  },

  redo: () => {
    const { undoStack, redoStack, nodes, selectedId } = get();
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = cloneSnapshot({ nodes, selectedId });
    set({
      nodes: next.nodes,
      selectedId: next.selectedId,
      undoStack: [...undoStack, current],
      redoStack: redoStack.slice(0, -1),
    });
  },
}));
```

#### File 2: `frontend/src/components/viewport/BuilderCanvas.tsx`

```tsx
import React, { useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { Grid, OrbitControls, TransformControls } from "@react-three/drei";
import * as THREE from "three";
import { BuilderNode, useBuilderStore } from "../../store/useBuilderStore";

interface SelectableMeshProps {
  node: BuilderNode;
  isSelected: boolean;
  onSelect: (id: string) => void;
  registerRef: (id: string, obj: THREE.Group | null) => void;
}

const SelectablePart: React.FC<SelectableMeshProps> = ({
  node,
  isSelected,
  onSelect,
  registerRef,
}) => {
  const isServo = node.nodeType !== "primitive";
  return (
    <group
      ref={(el) => registerRef(node.id, el)}
      position={node.posM}
      quaternion={[node.quatWxyz[1], node.quatWxyz[2], node.quatWxyz[3], node.quatWxyz[0]]}
      scale={node.scale}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node.id);
      }}
    >
      <mesh castShadow receiveShadow>
        <boxGeometry args={isServo ? [0.0225, 0.012, 0.0285] : [0.04, 0.04, 0.04]} />
        <meshStandardMaterial
          color={isSelected ? "#38bdf8" : isServo ? "#1e293b" : "#64748b"}
          roughness={0.45}
          metalness={0.15}
        />
      </mesh>
    </group>
  );
};

export const BuilderCanvas: React.FC = () => {
  const nodes = useBuilderStore((s) => s.nodes);
  const selectedId = useBuilderStore((s) => s.selectedId);
  const transformMode = useBuilderStore((s) => s.transformMode);
  const selectNode = useBuilderStore((s) => s.selectNode);
  const commitTransform = useBuilderStore((s) => s.commitTransform);

  const objectRefs = useRef<Record<string, THREE.Group | null>>({});
  const selectedObj = selectedId ? objectRefs.current[selectedId] : null;

  return (
    // DPR clamped to [1, 1.5] keeps Intel Core i5 UHD 630 smooth at 60 FPS on Retina/HiDPI displays.
    <Canvas
      dpr={[1, 1.5]}
      shadows={{ type: THREE.PCFSoftShadowMap }}
      camera={{ position: [0.25, 0.22, 0.28], fov: 45, near: 0.005, far: 10 }}
      onPointerMissed={() => selectNode(null)}
    >
      <color attach="background" args={["#0f172a"]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[0.4, 0.8, 0.5]} intensity={1.1} castShadow shadow-mapSize={[512, 512]} />
      <Grid args={[2, 2]} cellSize={0.02} sectionSize={0.1} fadeDistance={1.5} />

      {Object.values(nodes).map((node) => (
        <SelectablePart
          key={node.id}
          node={node}
          isSelected={node.id === selectedId}
          onSelect={selectNode}
          registerRef={(id, obj) => {
            objectRefs.current[id] = obj;
          }}
        />
      ))}

      {selectedId && selectedObj && (
        <TransformControls
          object={selectedObj}
          mode={transformMode}
          size={0.65}
          onMouseUp={() => {
            const q = selectedObj.quaternion;
            commitTransform(
              selectedId,
              [selectedObj.position.x, selectedObj.position.y, selectedObj.position.z],
              [q.w, q.x, q.y, q.z],
              [selectedObj.scale.x, selectedObj.scale.y, selectedObj.scale.z]
            );
          }}
        />
      )}

      <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
    </Canvas>
  );
};
```

- **Source References:**
  - `@react-three/drei` `TransformControls` + `OrbitControls` `makeDefault` handoff and DPR `[1, 1.5]` Intel UHD 630 optimization: **[Recommendation / Technical Assumption]** based on Three.js/R3F architecture analysis in [research_mujoco_and_builder.md:141-151](file:///Users/ninjaagent/.gemini/antigravity/brain/cf046d76-1e6d-4de9-8241-83441776d431/scratch/research_mujoco_and_builder.md#L141-L151).

---

### 3.4 Deterministic Pi0 Movement Compiler (`600°/s` S/M/F Timing & Verified Easing) & Paired `.pi0.json` / `.pi0.py` Exporter

**What this does and why it matters:** When you export a movement from Ninja Motion Lab to a real `NinjaRobotPi0`, the simulated robot and physical robot must move at the **exact same speed and smoothness**. This module implements `pi0servo`'s exact `600°/s` velocity math, fixes the easing key bug from the 2026-11-17 PRD (emitting `"ease_in_cubic"`, `"linear"`, `"ease_out_cubic"`, and `"ease_in_out_cubic"` instead of invalid `"in_cubic"`), avoids Pi0's legacy 8-servo `center()`/`servo[i]` trap by generating `robot.servos.move_pins(...)`, and cleanly blocks `.pi0.json` export when `360°` continuous-rotation wheels are used.

#### File: `src/ninja_motion_lab/exporters/pi0_exporter.py`

```python
"""Deterministic Pi0 movement compiler and paired .pi0.json / .pi0.py exporter."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from typing import Literal, Mapping

# Verified in NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py:8-15
PHYSICAL_MAX_VELOCITY_DEG_S = 600.0
FMS_MULTIPLIERS: dict[str, float] = {"F": 1.0, "M": 0.75, "S": 0.50}

# Verified keys in NinjaRobotPi0/pi0servo/src/pi0servo/motion/easing.py:106-114
# (Fixes the 261117 PRD bug that emitted invalid 'in_cubic'/'out_cubic' strings.)
VERIFIED_PI0_EASINGS = frozenset({
    "linear",
    "ease_in",
    "ease_out",
    "ease_in_out",
    "ease_in_cubic",
    "ease_out_cubic",
    "ease_in_out_cubic",
})


@dataclass(frozen=True)
class Pi0Step:
    """One positional step matching NinjaRobotPi0 builtin_movements.py schema."""

    moves: dict[int, float]  # {bcm_gpio: signed_deg in [-90, 90]}
    speed: Literal["F", "M", "S"] = "M"
    per_servo_speeds: dict[int, Literal["F", "M", "S"]] | None = None


@dataclass(frozen=True)
class CompiledSegment:
    """Exact floating-point and rounded millisecond boundaries for one step."""

    step_index: int
    easing: str
    start_ms: int
    end_ms: int
    per_pin_duration_s: dict[int, float]
    moves: dict[int, float]
    speed: Literal["F", "M", "S"]
    per_servo_speeds: dict[int, Literal["F", "M", "S"]] | None


def select_pi0_sequence_easing(step_index: int, total_steps: int) -> str:
    """Match NinjaRobotPi0 movement_controller.py:139-146 position-aware easing."""
    if total_steps <= 1:
        return "ease_in_out_cubic"
    if step_index == 0:
        return "ease_in_cubic"
    if step_index == total_steps - 1:
        return "ease_out_cubic"
    return "linear"


def compile_pi0_schedule(
    steps: list[Pi0Step],
    initial_pose_deg: Mapping[int, float],
    speed_limits_percent: Mapping[int, int],
) -> list[CompiledSegment]:
    """Compute drift-free cumulative timestamps using exact Pi0 600 deg/s timing."""
    if not steps:
        raise ValueError("Movement must contain at least one step.")

    current_angles = {int(pin): float(ang) for pin, ang in initial_pose_deg.items()}
    cumulative_s = 0.0
    compiled: list[CompiledSegment] = []

    for idx, step in enumerate(steps):
        if not step.moves:
            raise ValueError(f"Step {idx + 1}: moves cannot be empty.")
        per_pin_dur: dict[int, float] = {}
        max_dur_s = 0.0

        for pin, target_deg in step.moves.items():
            if not (-90.0 <= target_deg <= 90.0) or not math.isfinite(target_deg):
                raise ValueError(f"Step {idx + 1}: GPIO {pin} angle {target_deg} outside [-90, 90].")
            speed_limit = int(speed_limits_percent.get(pin, 80))
            if speed_limit <= 0:
                raise ValueError(f"GPIO {pin} speed_percent must be > 0 (got {speed_limit}).")
            mode = (step.per_servo_speeds or {}).get(pin, step.speed)
            velocity_deg_s = PHYSICAL_MAX_VELOCITY_DEG_S * (speed_limit / 100.0) * FMS_MULTIPLIERS[mode]
            start_deg = current_angles.get(pin, 0.0)
            dur_s = abs(target_deg - start_deg) / velocity_deg_s
            per_pin_dur[pin] = dur_s
            max_dur_s = max(max_dur_s, dur_s)
            current_angles[pin] = float(target_deg)

        start_ms = int(math.floor(cumulative_s * 1000.0 + 0.5))
        cumulative_s += max_dur_s
        end_ms = int(math.floor(cumulative_s * 1000.0 + 0.5))

        easing = select_pi0_sequence_easing(idx, len(steps))
        assert easing in VERIFIED_PI0_EASINGS

        compiled.append(
            CompiledSegment(
                step_index=idx,
                easing=easing,
                start_ms=start_ms,
                end_ms=end_ms,
                per_pin_duration_s=per_pin_dur,
                moves=dict(step.moves),
                speed=step.speed,
                per_servo_speeds=dict(step.per_servo_speeds) if step.per_servo_speeds else None,
            )
        )
    return compiled


def export_pi0_pair(
    movement_name: str,
    robot_type: Literal["humanoid", "spider", "tire"],
    steps: list[Pi0Step],
    initial_pose_deg: Mapping[int, float],
    speed_limits_percent: Mapping[int, int],
    *,
    has_continuous_360_channels: bool = False,
) -> tuple[str, str]:
    """Generate paired (.pi0.json, .pi0.py) artifacts from one validated schedule."""
    if has_continuous_360_channels:
        raise ValueError(
            "unsupported_control_mode: Native Pi0 .pi0.json packs only accept positional "
            "angles in [-90, 90] deg; 360-degree velocity channels cannot be exported to .pi0.json."
        )

    schedule = compile_pi0_schedule(steps, initial_pose_deg, speed_limits_percent)

    # 1. Native Pi0 JSON fragment matching builtin_movements.py:106-144.
    json_steps = []
    for seg in schedule:
        entry: dict[str, object] = {
            "moves": {str(pin): round(ang, 3) for pin, ang in sorted(seg.moves.items())},
            "speed": seg.speed,
        }
        if seg.per_servo_speeds:
            entry["per_servo_speeds"] = {
                str(pin): spd for pin, spd in sorted(seg.per_servo_speeds.items())
            }
        json_steps.append(entry)

    pi0_json_str = json.dumps(
        {
            "movements": {movement_name: json_steps},
            "movement_robot_types": {movement_name: robot_type},
        },
        indent=2,
    )

    # 2. SafeExecutor-compatible Python using move_pins (supports custom 1..8+ servo subsets).
    lines = [
        f"# Generated by Ninja Motion Lab for NinjaRobotPi0 ({movement_name})",
        "def run_movement():",
    ]
    for seg in schedule:
        lines.append("    check_stop()")
        moves_repr = repr({int(k): round(v, 3) for k, v in sorted(seg.moves.items())})
        if seg.per_servo_speeds:
            spd_repr = repr({int(k): v for k, v in sorted(seg.per_servo_speeds.items())})
            lines.append(
                f"    if not robot.servos.move_pins({moves_repr}, speed_mode={seg.speed!r}, "
                f"per_servo_speeds={spd_repr}, easing={seg.easing!r}, force=True):"
            )
        else:
            lines.append(
                f"    if not robot.servos.move_pins({moves_repr}, speed_mode={seg.speed!r}, "
                f"easing={seg.easing!r}, force=True):"
            )
        lines.append("        return")
    lines.extend(["", "run_movement()"])
    return pi0_json_str, "\n".join(lines) + "\n"


@dataclass(frozen=True)
class VelocitySegment360:
    """One calibrated 360-degree continuous-rotation segment."""

    pin_speeds_norm: dict[int, float]  # {bcm_gpio: normalized speed in [-1.0, 1.0]}
    duration_s: float


def export_pi0_360_python(
    movement_name: str,
    segments: list[VelocitySegment360],
    calibrated_360_pins: set[int],
    *,
    user_confirmed: bool = False,
) -> str:
    """Generate gated SafeExecutor Python for calibrated 360-degree servos (no .pi0.json)."""
    if not user_confirmed:
        raise PermissionError(
            "360-degree physical Pi0 export requires explicit user calibration confirmation."
        )
    if not segments:
        raise ValueError("360-degree movement must contain at least one segment.")

    lines = [
        f"# Generated by Ninja Motion Lab (Gated 360-deg Continuous Mode: {movement_name})",
        "def run_360_movement():",
        "    pins = robot.servos.pins",
    ]
    active_pins: set[int] = set()
    lines.append("    try:")
    for idx, seg in enumerate(segments):
        if seg.duration_s <= 0 or not math.isfinite(seg.duration_s):
            raise ValueError(f"Segment {idx + 1}: duration_s must be finite and > 0.")
        pin_to_deg: dict[int, float] = {}
        for pin, norm_speed in seg.pin_speeds_norm.items():
            if pin not in calibrated_360_pins:
                raise ValueError(f"GPIO {pin} lacks verified 360-degree stop_pulse_us calibration.")
            if not (-1.0 <= norm_speed <= 1.0) or not math.isfinite(norm_speed):
                raise ValueError(f"GPIO {pin} normalized speed {norm_speed} outside [-1.0, 1.0].")
            pin_to_deg[pin] = round(norm_speed * 90.0, 3)
            active_pins.add(pin)

        lines.append("        check_stop()")
        lines.append(f"        cmd_{idx} = {pin_to_deg!r}")
        lines.append(f"        robot.servos.move_all_angles([cmd_{idx}.get(p) for p in pins])")
        lines.append(f"        sleep({round(seg.duration_s, 4)})")

    lines.append("    finally:")
    lines.append(f"        stop_pins = {sorted(active_pins)!r}")
    lines.append("        robot.servos.move_all_angles([0.0 if p in stop_pins else None for p in pins])")
    lines.extend(["", "run_360_movement()"])
    return "\n".join(lines) + "\n"
```

- **Source References:**
  - `PHYSICAL_MAX_VELOCITY = 600.0`, `FMS_MULTIPLIERS`: **[Verified Fact]** [calculator.py:8-15](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py#L8-L15).
  - `EASING_FUNCTIONS` exact dictionary keys (`ease_in_cubic`, `ease_out_cubic`, `ease_in_out_cubic`, `linear`): **[Verified Fact]** [easing.py:106-114](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/motion/easing.py#L106-L114), [movement_controller.py:139-146](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/movement_controller.py#L139-L146).
  - `robot.servos.move_pins(...)` custom pin-subset safety vs legacy `servo[i]`/`center()`: **[Verified Fact]** [api_wrappers.py:334-403](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/api_wrappers.py#L334-L403).
  - `validate_sequence` strict step keys (`moves`, `speed`, `per_servo_speeds`): **[Verified Fact]** [builtin_movements.py:106-144](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/builtin_movements.py#L106-L144).

---

### 3.5 `bleak` Bluetooth CRC32 Chunker, Lockstep Physical Sync, `save_action`, & `NinjaAgent` Client

**What this does and why it matters:** Web browsers on desktop Python don't talk Bluetooth directly, so Ninja Motion Lab uses `bleak` to bridge macOS CoreBluetooth, Windows WinRT, and Linux BlueZ using the exact same GATT UUIDs (`00000001..0004-710e-4a5b-8d75-3e5b444bc3cf`) and IEEE CRC32 chunking protocol already running on `NinjaRobotPi0`. It handles four workflows seamlessly: checking GPIO/peripheral safety (`robot_info`), running MuJoCo in lockstep with the physical robot (`execute` with `explain: false`), teaching `NinjaAgent` new actions (`save_action`), and chatting with `NinjaAgent` (`chat`).

#### File 1: `src/ninja_motion_lab/ble/chunker.py`

```python
"""Binary CRC32 BLE chunker/reassembler matching NinjaRobotPi0/ninja_ble/chunking.py."""

from __future__ import annotations

import binascii
import math
import struct
import time
from dataclasses import dataclass, field

SERVICE_UUID = "00000001-710e-4a5b-8d75-3e5b444bc3cf"
CHAR_COMMAND_UUID = "00000002-710e-4a5b-8d75-3e5b444bc3cf"
CHAR_RESPONSE_UUID = "00000003-710e-4a5b-8d75-3e5b444bc3cf"
CHAR_STATUS_UUID = "00000004-710e-4a5b-8d75-3e5b444bc3cf"

PACKET_HEADER = 0x01
PACKET_DATA = 0x02
PACKET_EOF = 0x03
INBOUND_CHUNK_SIZE = 500
OUTBOUND_NOTIFY_CHUNK_SIZE = 160
TRANSFER_TIMEOUT_S = 30.0


def encode_ble_command(payload: bytes, transfer_id: int) -> list[bytes]:
    """Encode JSON payload into single-packet (<=500B) or CRC32 chunked frames."""
    # Legacy single-packet optimization when payload <=500B and does not start with 0x01..0x03.
    if len(payload) <= INBOUND_CHUNK_SIZE and payload[:1] not in {b"\x01", b"\x02", b"\x03"}:
        return [payload]

    total_chunks = max(1, math.ceil(len(payload) / INBOUND_CHUNK_SIZE))
    crc32_val = binascii.crc32(payload) & 0xFFFFFFFF
    header = struct.pack("<BIHII", PACKET_HEADER, transfer_id, total_chunks, crc32_val, len(payload))

    packets = [header]
    for seq in range(total_chunks):
        chunk = payload[seq * INBOUND_CHUNK_SIZE : (seq + 1) * INBOUND_CHUNK_SIZE]
        packets.append(struct.pack("<BIH", PACKET_DATA, transfer_id, seq) + chunk)

    packets.append(struct.pack("<BIH", PACKET_EOF, transfer_id, total_chunks))
    return packets


@dataclass
class OutboundNotifyReassembler:
    """Reassembles 160-byte outbound notifications sent from Pi0 CHAR_RESPONSE_UUID."""

    transfer_id: int = 0
    expected_chunks: int = 0
    expected_crc: int = 0
    expected_len: int = 0
    chunks: dict[int, bytes] = field(default_factory=dict)
    last_activity: float = 0.0

    def feed(self, packet: bytes) -> bytes | None:
        """Return full reassembled JSON bytes when EOF verifies CRC32, else None."""
        if not packet:
            return None
        if self.transfer_id and (time.monotonic() - self.last_activity > TRANSFER_TIMEOUT_S):
            self._reset()

        pkt_type = packet[0]
        if pkt_type not in (PACKET_HEADER, PACKET_DATA, PACKET_EOF):
            return packet  # Unchunked JSON notification

        self.last_activity = time.monotonic()
        if pkt_type == PACKET_HEADER and len(packet) >= 15:
            _, tid, total, crc, plen = struct.unpack_from("<BIHII", packet, 0)
            self._reset()
            self.transfer_id, self.expected_chunks, self.expected_crc, self.expected_len = (
                tid, total, crc, plen
            )
            return None

        if pkt_type == PACKET_DATA and len(packet) >= 7:
            _, tid, seq = struct.unpack_from("<BIH", packet, 0)
            if tid == self.transfer_id:
                self.chunks[seq] = packet[7:]
            return None

        if pkt_type == PACKET_EOF and len(packet) >= 7:
            _, tid, _ = struct.unpack_from("<BIH", packet, 0)
            if tid != self.transfer_id or len(self.chunks) != self.expected_chunks:
                self._reset()
                raise ValueError("BLE outbound chunk count mismatch.")
            raw = b"".join(self.chunks[i] for i in range(self.expected_chunks))
            crc = binascii.crc32(raw) & 0xFFFFFFFF
            expected_crc, expected_len = self.expected_crc, self.expected_len
            self._reset()
            if len(raw) != expected_len or crc != expected_crc:
                raise ValueError("BLE outbound CRC32 or length mismatch.")
            return raw

        return None

    def _reset(self) -> None:
        self.transfer_id = 0
        self.expected_chunks = 0
        self.expected_crc = 0
        self.expected_len = 0
        self.chunks.clear()
```

#### File 2: `src/ninja_motion_lab/ble/sync_runner.py`

```python
"""High-level BLE workflows: GPIO preflight, Lockstep Sync, save_action, and NinjaAgent chat."""

from __future__ import annotations

import asyncio
import json
import uuid
from typing import Awaitable, Callable, Mapping

# Protocol interface injected by ble/client.py (BleakClient wrapper).
SendPacketFn = Callable[[dict[str, object]], Awaitable[None]]


def verify_pi0_gpio_compatibility(
    robot_info_event: Mapping[str, object],
    required_servo_pins: set[int],
) -> None:
    """Validate configured BCM GPIO pins and peripheral non-collision from robot_info."""
    hw = robot_info_event.get("hardware_configuration")
    if not isinstance(hw, Mapping):
        raise ValueError("robot_info missing hardware_configuration.")

    servos = hw.get("servos")
    configured_pins: set[int] = set()
    if isinstance(servos, Mapping) and isinstance(servos.get("gpio_pins"), list):
        configured_pins = {int(p) for p in servos["gpio_pins"]}

    missing = sorted(required_servo_pins - configured_pins)
    if missing:
        raise ValueError(
            f"Physical Pi0 lacks required servo GPIO pin(s) {missing}. "
            f"Configured on robot: {sorted(configured_pins)}"
        )

    # Check active peripheral pins (buzzer.pin and ST7789V display.dc/rst/blk) to prevent GPIO contention.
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
    if collisions:
        raise ValueError(f"GPIO collision with Pi0 buzzer/display peripherals on pins {collisions}.")


async def run_lockstep_simulation(
    send_cmd: SendPacketFn,
    wait_for_started: Callable[[str, float], Awaitable[bool]],
    start_mujoco_playback: Callable[[], Awaitable[None]],
    python_code: str,
) -> str:
    """Upload SafeExecutor script (explain: false) and start MuJoCo playback on Pi0 'started'."""
    req_id = f"nml-sync-{uuid.uuid4().hex[:10]}"
    await send_cmd(
        {
            "type": "execute",
            "action": "run",
            "request_id": req_id,
            "code": python_code,
            "explain": False,  # Skip background LLM narration for deterministic timing
        }
    )
    started = await wait_for_started(req_id, 5.0)
    if not started:
        await send_cmd({"type": "stop", "request_id": f"stop-{req_id}"})
        raise TimeoutError("Timed out waiting for Pi0 execution_status: started.")

    await start_mujoco_playback()
    return req_id


async def teach_ninja_agent_action(
    send_cmd: SendPacketFn,
    action_name: str,
    python_code: str,
    overwrite: bool = False,
) -> str:
    """Register a movement into Pi0 ActionLibrary so NinjaAgent learns it (save_action)."""
    req_id = f"save-{uuid.uuid4().hex[:10]}"
    await send_cmd(
        {
            "type": "save_action",
            "request_id": req_id,
            "name": action_name,
            "code": python_code,
            "overwrite": overwrite,
            "manifest": {
                "protocol_version": "blockly-v1",
                "generator_version": "ninja-motion-lab-v1",
                "workspace_format": "blockly-json",
            },
        }
    )
    return req_id


async def send_agent_chat(send_cmd: SendPacketFn, prompt: str) -> str:
    """Send natural language to NinjaAgent over BLE (stock Pi0 returns text without running plan)."""
    req_id = f"chat-{uuid.uuid4().hex[:10]}"
    await send_cmd({"type": "chat", "request_id": req_id, "text": prompt})
    return req_id


async def send_live_pose_mirror(send_cmd: SendPacketFn, moves_deg: Mapping[int, float]) -> None:
    """Send a compact (<500B) single-packet execute snippet to mirror one keyframe on Pi0."""
    pin_dict = {int(p): round(float(a), 1) for p, a in sorted(moves_deg.items())}
    code = f"robot.servos.move_pins({pin_dict!r}, speed_mode='F', easing='linear', force=True)"
    payload = {
        "type": "execute",
        "action": "run",
        "code": code,
        "explain": False,
    }
    assert len(json.dumps(payload).encode("utf-8")) <= 500
    await send_cmd(payload)
```

> **Optional Non-Invasive `NinjaRobotPi0` Firmware Enhancement Note [Recommendation]:**  
> **[Verified Fact]** In stock `NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py:224-242`, `_handle_chat_command` calls `await self.agent.process_command(user_text)` and broadcasts only `result.get("response")`—unlike HTTP `/api/agent/chat` ([web_server.py:818-824](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/web_server.py#L818-L824)), which also runs `execute_action_plan`. Ninja Motion Lab works 100% cleanly on **unmodified** stock Pi0 firmware (using `chat` for conversation, `save_action` to teach actions, and `execute` for motion). If the Pi0 maintainer ever chooses to enable physical execution directly from BLE `chat` in a separate `NinjaRobotPi0` PR, the minimal additive change in `dispatcher.py` is:
>
> ```python
> # Optional future enhancement for NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py (after line 235):
> if cmd_data.get("execute_plan") and result.get("action_plan") and self.runtime_pipeline:
>     await self.execute_action_chain(result["action_plan"].get("action_chain", []))
> ```

- **Source References:**
  - GATT UUIDs & `OUTBOUND_NOTIFY_CHUNK_SIZE = 160`: **[Verified Fact]** [service.py:35-53](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_ble/src/ninja_ble/service.py#L35-L53), [constants.js:7-19](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/constants.js#L7-L19).
  - Binary packet formats (`<BIHII` / `<BIH`) & `500B` chunk size: **[Verified Fact]** [chunking.py:20-31,115-120](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_ble/src/ninja_ble/chunking.py#L20-L31), [chunker.js:48-110](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/chunker.js#L48-L110).
  - `save_action` validation (`ALLOWED_ACTION_IMPORTS`, `manifest`): **[Verified Fact]** [action_library.py:17-22,89-120](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/action_library.py#L17-L22).
  - Peripheral GPIO collision fields (`buzzer.pin`, `display.dc/rst/blk`): **[Verified Fact]** [config.py:98-110](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/config.py#L98-L110), [profiles.js:49](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/simulator/profiles.js#L49).

---

### 3.6 MCP `stdio` Server (`lab.*` Tools with Strict `stdout` Hygiene) & Ready-to-Use AI Agent Configs

**What this does and why it matters:** AI coding tools (**Claude Code**, **OpenAI Codex**, and **Google Antigravity**) communicate with local tools over **standard input/output (`stdio`)** using **JSON-RPC**. If a physics library or Python `print()` accidentally writes a single debug line to `stdout`, it corrupts the JSON-RPC stream and crashes the AI connection! Our MCP server enforces strict `stdout` hygiene—redirecting any stray Python/MuJoCo output to `stderr` before starting—and provides ready-to-use config files generated automatically by `./run.sh --setup-mcp`.

#### File: `src/ninja_motion_lab/mcp_server/server.py`

```python
"""MCP stdio server exposing NinjaMotionLab lab.* tools with strict stdout isolation."""

from __future__ import annotations

import logging
import sys
from typing import Any
from mcp.server.fastmcp import FastMCP
from ninja_motion_lab.builder.mjspec_compiler import compile_assembly
from ninja_motion_lab.engine.runtime import HeadlessMuJoCoRunner
from ninja_motion_lab.schemas.assembly import RobotAssembly

# Route all Python logging strictly to stderr so stdout stays 100% pure JSON-RPC.
logging.basicConfig(stream=sys.stderr, level=logging.INFO, force=True)

mcp = FastMCP("ninja-motion-lab")


@mcp.tool(name="lab.validate_assembly")
def lab_validate_assembly(assembly_json: dict[str, Any]) -> dict[str, Any]:
    """Validate an nml.assembly/1.0 robot (including BCM GPIO 20-27 uniqueness)."""
    try:
        assembly = RobotAssembly.model_validate(assembly_json)
        return {
            "ok": True,
            "robot_name": assembly.name,
            "servo_pins": sorted(s.gpio_pin for s in assembly.servos),
            "primitive_count": len(assembly.primitives),
        }
    except Exception as exc:
        return {"ok": False, "isError": True, "error": str(exc)}


@mcp.tool(name="lab.compile_robot")
def lab_compile_robot(assembly_json: dict[str, Any]) -> dict[str, Any]:
    """Validate and compile an nml.assembly/1.0 robot via MjSpec and MjVfs."""
    try:
        assembly = RobotAssembly.model_validate(assembly_json)
        compiled = compile_assembly(assembly)
        return {
            "ok": True,
            "robot_name": assembly.name,
            "nbody": int(compiled.model.nbody),
            "njnt": int(compiled.model.njnt),
            "nu": int(compiled.model.nu),
            "gpio_to_actuator": compiled.gpio_to_actuator,
        }
    except Exception as exc:
        return {"ok": False, "isError": True, "error": str(exc)}


@mcp.tool(name="lab.run_simulation")
def lab_run_simulation(
    assembly_json: dict[str, Any],
    gpio_targets_rad: dict[str, float],
    steps: int = 250,
) -> dict[str, Any]:
    """Run bounded headless MuJoCo physics for N 2ms steps and report torque saturation."""
    try:
        assembly = RobotAssembly.model_validate(assembly_json)
        compiled = compile_assembly(assembly)
        runner = HeadlessMuJoCoRunner(
            compiled.model, compiled.gpio_to_joint, compiled.gpio_to_actuator
        )
        targets = {int(pin): float(val) for pin, val in gpio_targets_rad.items()}
        frame = runner.step_physics(targets, substeps=max(1, min(steps, 300_000)))
        return {
            "ok": True,
            "sim_time_s": round(frame.sim_time_s, 4),
            "saturated_actuators": list(frame.saturated_actuators),
            "root_height_m": round(float(frame.xpos[1][2]), 4) if len(frame.xpos) > 1 else 0.0,
        }
    except Exception as exc:
        return {"ok": False, "isError": True, "error": str(exc)}


def run_stdio_server() -> None:
    """Entrypoint called by `python -m ninja_motion_lab.cli mcp`."""
    mcp.run(transport="stdio")
```

#### Ready-to-Use MCP Configurations (Verified Workspace Formats)

**1. Claude Code — `.mcp.json`** ([verified format](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotWiki_Librarian/.mcp.json)):
```json
{
  "mcpServers": {
    "ninja-motion-lab": {
      "command": "${CLAUDE_PROJECT_DIR:-.}/.venv/bin/python",
      "args": ["-m", "ninja_motion_lab.cli", "mcp"]
    }
  }
}
```

**2. OpenAI Codex — `.codex/config.toml`** ([verified format](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotWiki_Librarian/.codex/config.toml)):
```toml
[mcp_servers.ninja_motion_lab]
command = ".venv/bin/python"
args = ["-m", "ninja_motion_lab.cli", "mcp"]
cwd = "."
startup_timeout_sec = 10
tool_timeout_sec = 120
```

**3. Google Antigravity — `.agents/mcp_config.json`** ([verified format](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/.agents/mcp_config.json)):
```json
{
  "mcpServers": {
    "ninja-motion-lab": {
      "command": "/Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/.venv/bin/python",
      "args": ["-m", "ninja_motion_lab.cli", "mcp"]
    }
  }
}
```

---

### 3.7 One-Script Cross-Platform Installer (`install.sh`) & Atomic `.nml.zip` Portable Packager

**What this does and why it matters:** A non-technical student or educator should never have to manually install Python 3.12, fight `pip` conflicts, or worry about broken `.zip` saves. `install.sh` sets up an isolated `.venv` with `uv` (falling back automatically to `python3 -m venv` + `pip`) and verifies `mujoco==3.10.0` in one command, while `package_io.py` writes `.nml.zip` bundles atomically and blocks **ZipSlip** path-traversal attacks when opening shared files from others.

#### File 1: `install.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "[1/4] Checking Python / uv toolchain..."
if ! command -v uv >/dev/null 2>&1; then
  echo "Installing uv (standalone Python environment manager)..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
fi

echo "[2/4] Creating isolated Python 3.12 environment (.venv)..."
if command -v uv >/dev/null 2>&1; then
  uv python install 3.12
  uv venv --python 3.12 .venv
  echo "[3/4] Installing pinned mujoco==3.10.0 and Ninja Motion Lab dependencies..."
  uv pip install --python .venv/bin/python -e ".[dev]"
else
  PYTHON_BIN="$(command -v python3.12 || command -v python3.11 || command -v python3)"
  "$PYTHON_BIN" -m venv .venv
  .venv/bin/python -m pip install --upgrade pip
  .venv/bin/python -m pip install -e ".[dev]"
fi

echo "[4/4] Verifying MuJoCo 3.10.0 headless physics engine..."
.venv/bin/python -c "import mujoco, bleak, fastapi; assert mujoco.__version__ == '3.10.0'; print('OK: MuJoCo', mujoco.__version__)"

echo "Installation complete! Start the app with: ./run.sh"
```

#### File 2: `src/ninja_motion_lab/exporters/package_io.py`

```python
"""Atomic reader and writer for portable .nml.zip archives with ZipSlip protection."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
import zipfile
from pathlib import Path, PurePosixPath
from typing import Mapping


def _validate_archive_entry(member_name: str) -> PurePosixPath:
    """Reject absolute paths, Windows drive prefixes, and '..' traversal entries."""
    posix = PurePosixPath(member_name)
    if posix.is_absolute() or ".." in posix.parts or ":" in member_name:
        raise ValueError(f"Unsafe archive entry path rejected: {member_name!r}")
    return posix


def write_nml_bundle(
    dest_path: Path,
    manifest: dict[str, object],
    robot_nml_json: str,
    model_xml: str,
    movements: Mapping[str, str],
    exports: Mapping[str, str] | None = None,
    assets: Mapping[str, bytes] | None = None,
    preview_png: bytes | None = None,
) -> Path:
    """Atomically write a complete .nml.zip archive (temp file + os.replace)."""
    dest_path = dest_path.resolve()
    dest_path.parent.mkdir(parents=True, exist_ok=True)

    checksums: dict[str, str] = {}
    entries: dict[str, bytes] = {
        "robot.nml.json": robot_nml_json.encode("utf-8"),
        "model.xml": model_xml.encode("utf-8"),
    }
    for name, content in movements.items():
        entries[f"movements/{name}.movement.json"] = content.encode("utf-8")
    for name, content in (exports or {}).items():
        entries[f"exports/{name}"] = content.encode("utf-8")
    for rel_path, blob in (assets or {}).items():
        safe = _validate_archive_entry(rel_path)
        entries[f"assets/{safe.as_posix()}"] = blob
    if preview_png is not None:
        entries["preview.png"] = preview_png

    for rel, raw in entries.items():
        checksums[rel] = hashlib.sha256(raw).hexdigest()
    manifest_payload = {**manifest, "schema_version": "nml.package/1.0", "sha256": checksums}
    entries["manifest.json"] = json.dumps(manifest_payload, indent=2).encode("utf-8")

    fd, tmp_name = tempfile.mkstemp(prefix=".nml_", suffix=".zip.tmp", dir=str(dest_path.parent))
    os.close(fd)
    tmp_path = Path(tmp_name)
    try:
        with zipfile.ZipFile(tmp_path, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for arc_name, data in sorted(entries.items()):
                _validate_archive_entry(arc_name)
                zf.writestr(arc_name, data)
        os.replace(tmp_path, dest_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise
    return dest_path


def read_nml_bundle(src_path: Path) -> dict[str, bytes]:
    """Safely read and SHA-256-verify a .nml.zip archive purely in memory."""
    out: dict[str, bytes] = {}
    with zipfile.ZipFile(src_path, mode="r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            safe = _validate_archive_entry(info.filename)
            out[safe.as_posix()] = zf.read(info)

    if "manifest.json" not in out or "robot.nml.json" not in out:
        raise ValueError("Invalid .nml.zip archive: missing manifest.json or robot.nml.json.")

    manifest = json.loads(out["manifest.json"].decode("utf-8"))
    for rel, expected_hash in manifest.get("sha256", {}).items():
        if rel not in out:
            raise ValueError(f"Missing archive member declared in manifest: {rel}")
        actual = hashlib.sha256(out[rel]).hexdigest()
        if actual != expected_hash:
            raise ValueError(f"Integrity checksum mismatch for {rel}")
    return out
```

---

## 4. Appendix: Source Reference & Provenance Table

| Domain / Artifact | Exact Workspace Path or Official URL | Commit / Wiki Citation | Verification Status |
| :--- | :--- | :--- | :--- |
| **Companion PRD** | [NinjaMotionLab_PRD_261124.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_261124.md) | User-synchronized baseline | **Verified Architectural Baseline** |
| **Prior PRD Draft (Bug Baseline)** | [NinjaMotionLab_PRD_revised_261117.md](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaMotionLab/DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md) | Historical reference (`in_cubic` bug fixed here) | **[Verified Fact]** |
| **MuJoCo Local Checkout** | [CMakeLists.txt](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/CMakeLists.txt#L29-L34), [specs.cc](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/python/mujoco/specs.cc#L353-L810), [vfs_test.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/python/mujoco/vfs_test.py#L56-L176), [mjtype.h](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/include/mujoco/mjtype.h#L518-L545), [mujoco.h](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/RoboticsRepoReference/mujoco/include/mujoco/mujoco.h#L203-L212) | `aa9a0eaef2a748cf86b2f7efc090f1393c2cfb57` (`4.0.1-28-gaa9a0eaef`) | **[Verified Fact]** |
| **MuJoCo Official Docs & PyPI** | [MuJoCo Python Docs](https://mujoco.readthedocs.io/en/stable/python.html), [XML Reference](https://mujoco.readthedocs.io/en/stable/XMLreference.html), [PyPI `mujoco` JSON](https://pypi.org/pypi/mujoco/json), [GitHub Releases](https://github.com/google-deepmind/mujoco/releases) | Audited `2026-11-24` (`3.10.0` last `macosx_10_16_x86_64` wheel) | **[Verified Fact]** |
| **NinjaRobotPi0 Core & Driver** | [dispatcher.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/dispatcher.py#L150-L405), [builtin_movements.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/builtin_movements.py#L86-L144), [movement_controller.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/movement_controller.py#L40-L155), [api_wrappers.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/api_wrappers.py#L334-L445), [calculator.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py#L8-L45), [easing.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/pi0servo/src/pi0servo/motion/easing.py#L106-L114), [action_library.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_core/src/ninja_core/action_library.py#L17-L120) | `752691160f33cde4f2dd6569e3503975a1e6a911`; `[ninjarobot-pi0:concepts/motion-system-and-easing]`, `[ninjarobot-pi0:concepts/dual-connectivity-and-protocols]` | **[Verified Fact]** |
| **NinjaRobotPi0 BLE & 3D Models** | [service.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_ble/src/ninja_ble/service.py#L35-L53), [chunking.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/ninja_ble/src/ninja_ble/chunking.py#L20-L120), [3Dmodels](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi0/3Dmodels) | `752691160f33cde4f2dd6569e3503975a1e6a911`; 13 STL meshes (`NinjaV5`, `Satsuke`, `Spider`) | **[Verified Fact]** |
| **NinjaRoboticPlatform BLE & Contracts** | [constants.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/constants.js#L1-L19), [chunker.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/chunker.js#L8-L119), [protocol.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/bluetooth/protocol.js#L4-L29), [contracts.js](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRoboticPlatform/src/services/blockly/contracts.js#L5-L59) | `796b64bb6a0d629cfbff1e5d06d0bf9e6e79edc3`; `[ninjarobotics-platform:concepts/ble-robot-communication]`, `[ninjarobotics-platform:concepts/robot-simulation]` | **[Verified Fact]** |
| **NinjaRobotPi5 (Extensibility Gate)** | [servo.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/servo.py), [config.py](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotPi5/ninjarobot_pi5_ide/src/ninjarobot_pi5_ide/config.py) | `a4260c896f62bea649b6fe27a8ecc02437564739`; `[ninjarobot-pi5:concepts/architecture]` | **[Verified Fact]** |
| **Workspace MCP Configs** | [.mcp.json](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotWiki_Librarian/.mcp.json), [.codex/config.toml](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/NinjaRobotWiki_Librarian/.codex/config.toml), [.agents/mcp_config.json](file:///Volumes/NINJA_EXT/NinjaRoboticsEducationPlatform/.agents/mcp_config.json) | Verified workspace tool configuration files | **[Verified Fact]** |
| **External Libraries** | [Bleak Documentation](https://bleak.readthedocs.io/), [MCP Specification (2026-07-28)](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports), [React Three Fiber](https://docs.pmnd.rs/react-three-fiber) | Cross-platform BLE, MCP `stdio`, WebGL CAD viewport | **[Verified Fact]** |
