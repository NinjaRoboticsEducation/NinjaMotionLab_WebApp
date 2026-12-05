---
type: Concept
title: Architecture, Installation & Local Runtime
description: Split FastAPI + headless MuJoCo 3.10.0 backend and pre-built React/Three.js
  frontend architecture, installation scripts, loopback guards, and /ws/sim streaming.
tags:
- architecture
- installation
- fastapi
- mujoco
- websocket
- frontend
- runtime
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
  target_hash: sha256:14fec039a0f6504ebca49ed3507c75ca42b6cd1a5f0fa6b6c20ce3e124c8dae5
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Architecture, mujoco==3.10.0 wheel rationale, launcher commands, and loopback
    Host/Origin guards match DevelopmentGuide.md, README.md, and PRD 261124.
  - Cross-platform fresh-install claims reflect documented installer behavior; clean-VM
    multi-OS installs were noted as unexecuted in the 2026-11-25 audit.
---

# Architecture, Installation & Local Runtime

## Split Local Architecture

Ninja Motion Lab separates physics computation from 3D visualization so end users need neither Node.js nor C++ build tools while developers retain strict typed contracts across Python and TypeScript.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

- **Local Python Backend (`http://127.0.0.1:8765`):** `FastAPI` + `uvicorn` (`src/ninja_motion_lab/server/app.py`) executes headless `mujoco==3.10.0`, validates kinematic assemblies and GPIO `20–27` mappings, compiles procedural `MjSpec` models, handles `.pi0.json`/`.pi0.py`/`.nml.zip` export/import, manages `bleak` BLE connections, and exposes the MCP `stdio` server (`cli.py mcp`).[^src-20261125-development-guide-v1]
- **Pre-Built Static Web UI (`frontend/dist/`):** FastAPI serves pre-compiled React 19.1, TypeScript, Vite 7.1, Three.js 0.180 (`@react-three/fiber`, `@react-three/drei`), and Zustand 5.0.8 assets on `/`, `/assets`, and `/icons`.[^src-20261125-development-guide-v1] Instead of rendering video frames in Python, the backend streams compact JSON `SimStatusSnapshot` frames over `WS /ws/sim` at ~30 Hz while the browser renders locally with `<Canvas dpr={[1, 1.5]}>`.[^src-20261125-development-guide-v1]
- **Eliminating macOS `mjpython` Traps:** Running MuJoCo's native `mujoco.viewer.launch_passive` on macOS requires the `mjpython` launcher because Cocoa restricts OpenGL windows to the main OS thread; headless MuJoCo avoids `mjpython` and Cocoa thread restrictions across macOS, Windows, and Linux.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

## `mujoco==3.10.0` Pin & Forward Compatibility

`pyproject.toml` pins `mujoco==3.10.0` (`requires-python = ">=3.11,<3.14"`, installed as Python 3.12) because PyPI metadata confirms `3.10.0` is the final release shipping prebuilt Intel macOS (`macosx_10_16_x86_64`) wheels alongside `macosx_11_0_arm64`, `win_amd64`, and `manylinux_2_27_x86_64`, avoiding Xcode/CMake source builds on Intel Macs.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1] `compile_assembly()` guards `3.16+`/`4.0.x` compiler attributes (`savecompiled`, `savecanonical`) with `hasattr(spec.compiler, ...)` for forward compatibility.[^src-20261125-development-guide-v1]

## One-Script Installation & CLI Launchers

End users install and launch from `NinjaMotionLab/` using one-script wrappers that provision an isolated `.venv` (~600 MB disk) via `uv` (with `python3 -m venv` + `pip` fallback) and assert `mujoco.__version__ == '3.10.0'`:[^src-20261125-readme-v1][^src-20261125-development-guide-v1]

| Platform | One-Time Install | Launch UI (`127.0.0.1:8765`) | Headless / Port / CLI Subcommands |
| :--- | :--- | :--- | :--- |
| **macOS (Intel / Apple Silicon) & Linux** | `chmod +x install.sh run.sh && ./install.sh` | `./run.sh` | `./run.sh --headless`, `./run.sh serve --port 8770`, `--setup-mcp`, `mcp`, `validate`, `simulate`, `export` |
| **Windows (PowerShell)** | `.\install.ps1` | `.\run.ps1` | `.\run.ps1 -Headless`, `.\run.ps1 serve --port 8770`, `-SetupMcp`, `mcp`, `validate`, `simulate`, `export` |

## Security Hardening & Transport Guards

- **Loopback `Host` & `Origin` Guards:** `loopback_host_guard` in `server/app.py` restricts HTTP requests to `127.0.0.1`, `localhost`, `::1`, or `[::1]` (returning HTTP `403` otherwise), CORS permits only local `:8765` and Vite dev `:5173` origins, and `ws_sim_endpoint` validates both `Host` and `Origin` before `accept()` (closing rejected sockets with WebSocket code `1008`).[^src-20261125-development-guide-v1]
- **Slow-Client Isolation:** `PoseBroadcaster` (`server/ws_stream.py`) broadcasts via `asyncio.gather` with `WS_SEND_TIMEOUT_S = 0.25`, evicting and closing (`code=1001`) slow or failed clients so browser stalls cannot block control or stop routes.[^src-20261125-development-guide-v1]

## Related Pages

- [3D Robot Builder & MjSpec Compiler](robot-builder-and-mjspec.md)
- [Physics Simulation & Trajectories](physics-simulation-and-trajectories.md)
- [MCP AI Tool Integration](mcp-ai-integration.md)
- [DevelopmentGuide.md Reference](../references/development-guide.md)
- [README.md Reference](../references/readme.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
