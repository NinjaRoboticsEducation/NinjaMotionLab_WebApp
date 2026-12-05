---
name: motionlab-validation
description: Select and run Ninja Motion Lab backend (ruff, mypy --strict, pytest), frontend (typecheck, lint, vitest, build), live server smoke, and strict LLM Wiki validation checks.
---

# Validate Ninja Motion Lab

Read [AGENTS.md](../../../AGENTS.md) and [DevelopmentGuide.md Section 2.3](../../../DevelopmentGuide.md#23-developer-setup-build-linting-typechecking--test-commands). Run backend commands from `NinjaMotionLab/` using `.venv/bin/`, frontend commands from `NinjaMotionLab/frontend/`, and wiki commands from `NinjaMotionLab/motionlab_wiki/`.

## 1. Focused Check Selection

| Changed Area | Focused Verification Command |
| :--- | :--- |
| Schemas, GPIO, `MjSpec` compiler, trajectories, checkpoints, `.nml.zip` | `.venv/bin/pytest -q tests/unit` |
| Presets, FastAPI REST/WebSocket, E2E flow, audit regressions, RTF benchmark | `.venv/bin/pytest -q tests/integration` |
| BLE chunking (`500 B`/`160 B` CRC32), pin/calibration checks, `mock-pi0`, `.nml_state/staged_ble.json` | `.venv/bin/pytest -q tests/ble_mock` |
| MCP `stdio` JSON-RPC isolation (`21` `lab.*` tools) & `--setup-mcp` configs | `.venv/bin/pytest -q tests/mcp` |
| React UI, Three.js viewport, Zustand stores, accessibility, `frontend/dist/` | `cd frontend && npm run typecheck && npm run lint && npm test && npm run build` |
| Docs, raw snapshots, `llmwiki` catalog/pages/semantic reviews | `cd motionlab_wiki && .venv/bin/llmwiki lint --strict && .venv/bin/llmwiki link check && .venv/bin/llmwiki index check` |

## 2. Full Validation Matrix (Required Before Handoff)

Run from `NinjaMotionLab/`:

```bash
.venv/bin/ruff check src tests
.venv/bin/ruff format --check src tests
.venv/bin/mypy --strict src
.venv/bin/pytest -q
git diff --check && git diff --cached --check
```

Run from `NinjaMotionLab/frontend/` (whenever frontend files changed or to verify static bundle parity):

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Run from `NinjaMotionLab/motionlab_wiki/` (whenever docs or wiki changed):

```bash
.venv/bin/llmwiki lint --strict
.venv/bin/llmwiki link check
.venv/bin/llmwiki index check
```

## 3. Live Server Smoke Check (When Server, WS, or UI Changed)

Start the server on an ephemeral or local port (`./run.sh --headless` or `.venv/bin/uvicorn ninja_motion_lab.server.app:app --host 127.0.0.1 --port 8765`), verify `GET /api/health` returns `mujoco_version: "3.10.0"`, `GET /api/presets` returns `pi0_spider` and `pi0_humanoid`, and `http://127.0.0.1:8765/` serves `frontend/dist/index.html` cleanly without console/404 errors.

## 4. Reporting Rules

- Report the exact commands executed, actual pass/fail/skip counts (current baseline: `42` pytest tests across `unit`, `integration`, `ble_mock`, `mcp`; `15` Vitest tests), and host Python/MuJoCo versions.
- Never claim physical hardware validation from simulated runs or `mock-pi0` rehearsals.
