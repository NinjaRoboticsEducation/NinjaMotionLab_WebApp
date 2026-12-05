# Ninja Motion Lab — Agent Instructions

Use this file when working inside the `NinjaMotionLab` repository root (standalone checkout or inside the `NinjaRoboticsEducationPlatform` workspace, where enclosing workspace rules also apply). Sibling robot repositories (`NinjaRobotPi0`, `NinjaRobotPi5`) remain read-only. For work inside the bundled knowledge base, follow [motionlab_wiki/AGENTS.md](motionlab_wiki/AGENTS.md).

## 1. Current Architecture Ground Truth

Verify behavior against source files and tests before editing; historical `DevelopmentDoc/` notes describe baseline design intent and audit context, while runtime code is authoritative.

- **Root & Python Runtime:** `pyproject.toml`, `src/ninja_motion_lab/`, Python `>=3.11,<3.14` (`.venv`, Python `3.12`), `mujoco==3.10.0` (headless), `FastAPI`, `uvicorn`, `websockets`, `bleak`, `mcp` (FastMCP `stdio`), `pydantic`, `numpy`.
- **Backend Layout (`src/ninja_motion_lab/`):**
  - `builder/`: `catalog.py` (MG90S `180°`/`360°` constants: `MG90S_ARMATURE=5e-5`, `MG90S_PASSIVE_DAMPING=0.001`, `MG90S_180_KP=3.5`, `MG90S_180_DAMPRATIO=0.6`, `MG90S_STALL_TORQUE_NM=0.18`, `MG90S_360_KV=0.05`), `mjspec_compiler.py` (`compiler.degree = False`, `_compute_min_geom_z`, `root_z_m=None` auto-floor), `tree_validator.py` (DFS cycle & safe mesh path checks).
  - `engine/`: `runtime.py` (`HeadlessMuJoCoRunner`, `evaluate_simulation_pass`), `supervisor.py` (`RunSupervisor`), `trajectory.py` (`TrajectoryScheduler`), `checkpoints.py` (`CheckpointStore` via `mjSTATE_INTEGRATION`).
  - `presets/`: `__init__.py` (`pi0_spider` with `root_z_m=0.049` and 20 movements; `pi0_humanoid` with `root_z_m=0.094` and 37 movements) plus `assets/*.stl`.
  - `schemas/`: `assembly.py` (`PI0_SERVO_GPIO_TO_HEADER`, `RobotAssembly`), `movement.py` (`EvidenceState`, `MovementDocument`, `validate_movement_against_assembly`), `package.py`, `profile.py`, `simulation.py`.
  - `exporters/`: `package_io.py` (`.nml.zip` atomic archive I/O), `pi0_exporter.py` (`.pi0.json` + `.pi0.py` + gated `360°` `servo.json`), `pi0_importer.py`.
  - `ble/`: `client.py` (`BleManager` with `mock-pi0` & `bleak`), `chunker.py` (`500 B` / `160 B` IEEE CRC32 framing), `staging_store.py` (`StagedBleStore` at `.nml_state/staged_ble.json`), `sync_runner.py`.
  - `mcp_server/`: `server.py` (21 `lab.*` tools on `stdio`), `tools.py` (`LabToolContext`), `config_gen.py` (`.codex/config.toml`, `.agents/mcp_config.json`, `.mcp.json`).
  - `server/`: `app.py` (`WorkspaceState`, FastAPI REST API + static `frontend/dist/` on `http://127.0.0.1:8765/`), `ws_stream.py` (`PoseBroadcaster` on `/ws/sim` at ~30 Hz).
  - `cli.py`: `ninja-motion-lab` CLI (`serve`, `mcp`, `setup-mcp`, `validate`, `simulate`, `export`).
- **Frontend (`frontend/`):** React 19 + TypeScript 5.9 + Vite 7 + Three.js (`@react-three/fiber`, `@react-three/drei`, `zustand`), built into `frontend/dist/`.
- **Bundled LLM Wiki (`motionlab_wiki/`):** Standalone OKF v0.2 `llmwiki` bundle (`.venv/bin/llmwiki` or `uv run --offline --no-sync llmwiki` from `motionlab_wiki/`).

## 2. Engineering & Safety Boundaries

1. **Headless MuJoCo Compilation:** Keep `spec.compiler.degree = False` in `compile_assembly()` and `sub.compiler.degree = False` in `_build_mg90s_subspec()` so hinge `range` and `ctrlrange` compile in exact radians. Use `root_z_m=None` (`_compute_min_geom_z`) for custom builds and explicit preset heights (`0.049` m / `0.094` m). Keep `preview_pose` (`mj_forward`) strictly separate from `step_physics` (`mj_step`).
2. **Single-Writer State & Atomic Integrity:** Preserve `WorkspaceState` single-writer playback control (`stop_playback_task()` before reload/reset/new/import), atomic writes (`os.replace`) in `package_io.py` and `StagedBleStore`, archive caps (`25 MiB` compressed, `64 MiB` uncompressed, `256` entries) with bidirectional SHA-256 & ZipSlip checks, and SHA-256 `(assembly_sha256, movement_sha256)` binding for the four-tier evidence model (`contract_checked`, `simulation_tested`/`simulation_passed`, `physically_validated`, `deployed`).
3. **BLE & Live-Hardware Approval Boundary:** Enforce unique BCM GPIO `20–27` (blocking buzzer `GPIO 18` and display `DC 14 / RST 15 / BLK 12`). MCP tools may only stage into `.nml_state/staged_ble.json` (`awaiting_human_confirmation`) and must **never** drive physical motors without explicit human UI confirmation (`user_confirmed=True` / `/api/ble/staged/{id}/approve`). Never mark `physically_validated` or `deployed` from mock rehearsal or offline export. Dispatch BLE `stop` **before** cancelling playback and broadcasting to WebSockets, enforce `360°` `center_pulse == stop_pulse_us`, and keep strict `mirror_pose` pin/bound checks.
4. **MCP `stdio` Stdout Cleanliness:** Route all Python logs to `sys.stderr` (`_configure_stderr_logging()`); keep `stdout` 100% pure JSON-RPC 2.0.
5. **Frontend Distribution Parity:** Rebuild `frontend/dist/` (`npm run build`) whenever `frontend/src/` or `frontend/public/` changes so FastAPI serves current assets without requiring Node.js at runtime.

## 3. Start a Change

1. Check `git status --short` in `NinjaMotionLab/` and preserve existing work.
2. Read [DevelopmentGuide.md](DevelopmentGuide.md) and query the bundled wiki first via [motionlab-wiki-query](.agents/skills/motionlab-wiki-query/SKILL.md) (read-only). Verify claims directly in source and tests.
3. Follow [motionlab-development](.agents/skills/motionlab-development/SKILL.md) for implementation across backend, frontend, schemas, presets, exporters, BLE, and MCP.

## 4. Validate Before Handoff

Run all applicable checks from `NinjaMotionLab/` (and `NinjaMotionLab/frontend/` / `NinjaMotionLab/motionlab_wiki/`):

```bash
# Backend QA (from NinjaMotionLab/)
.venv/bin/ruff check src tests
.venv/bin/ruff format --check src tests
.venv/bin/mypy --strict src
.venv/bin/pytest -q

# Frontend QA (from NinjaMotionLab/frontend/)
npm run lint && npm run typecheck && npm test && npm run build

# Wiki Strict QA (from NinjaMotionLab/motionlab_wiki/)
.venv/bin/llmwiki lint --strict
.venv/bin/llmwiki link check
.venv/bin/llmwiki index check

# Git diff hygiene (from NinjaMotionLab/)
git diff --check && git diff --cached --check
```

Use [motionlab-validation](.agents/skills/motionlab-validation/SKILL.md) for targeted test selection and live server smoke checks. Report exact commands, pass/skip counts, and never infer physical validation from simulation or mock BLE runs.

## 5. Mandatory Documentation & Wiki Synchronization Rule

**MANDATORY:** Whenever any feature, schema, REST/WebSocket endpoint, MCP tool, BLE protocol behavior, UI flow, or setup step is added or refined, you **MUST** update all three layers as part of the **same development workflow** — never as an optional follow-up:

1. **[README.md](README.md):** Update end-user workflows, requirements, UI/BLE/MCP usage, or troubleshooting.
2. **[DevelopmentGuide.md](DevelopmentGuide.md):** Update architecture, schemas, API/MCP tables, file tree, and QA commands.
3. **`motionlab_wiki/`:** Follow [motionlab-docs-sync](.agents/skills/motionlab-docs-sync/SKILL.md) and [DevelopmentGuide.md Section 6](DevelopmentGuide.md#6-project-instructions-agent-skills--llm-wiki-synchronization) to stage byte-identical raw snapshots (`cmp -s` + `shasum -a 256`), register/ingest via a validated `llmwiki` v2 plan, run semantic review, and verify `llmwiki lint --strict` passes with 0 errors and 0 warnings.

## 6. AI Coding Tool Entry Points

| Client | Project Entry Points | MCP Config (`./run.sh --setup-mcp`) |
| --- | --- | --- |
| **OpenAI Codex** | Open `NinjaMotionLab/` to load `AGENTS.md` and `.agents/skills/*/SKILL.md`. | `.codex/config.toml` |
| **Google Antigravity** | Open `NinjaMotionLab/` to load `AGENTS.md` and `.agents/skills/*/SKILL.md`. | `.agents/mcp_config.json` |
| **Claude Code** | [CLAUDE.md](CLAUDE.md) imports `@AGENTS.md`; `.claude/skills/*/SKILL.md` wrappers point to `.agents/skills/`. | `.mcp.json` |
| **Other Tools** | Read `AGENTS.md` and the relevant `.agents/skills/*/SKILL.md` directly. | [README.md MCP setup](README.md#6-mcp-server-tools-using-ai-coding-assistants) |
