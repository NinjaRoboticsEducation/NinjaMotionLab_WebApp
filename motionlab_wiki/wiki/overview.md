---
type: Concept
title: Ninja Motion Lab Wiki Overview
description: Canonical overview of Ninja Motion Lab's architecture, 3D robot builder,
  headless MuJoCo 3.10.0 physics engine, Pi0 BLE bridge, MCP server, presets, and
  documentation sync workflow.
tags:
- overview
- ninjamotionlab
- mujoco
- pi0
- ble
- mcp
- okf
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-readme-v1
  resource: /references/readme.md
  title: Ninja Motion Lab User Manual (README.md, v1)
  content_hash: sha256:080fb7628357af9b011ba25ec0994b3deb45754ece962f634775e92153693d76
- id: src-20261125-development-guide-v1
  resource: /references/development-guide.md
  title: Ninja Motion Lab Technical Developer Guide (DevelopmentGuide.md, v1)
  content_hash: sha256:b934377b66ae29ab55284156b04ac0e490c0adc3579fc1d91f2bfd1429c2286c
- id: src-20261125-prd-261124-v1
  resource: /references/prd-261124.md
  title: Ninja Motion Lab PRD 2026-11-24 (prd-261124-v1)
  content_hash: sha256:89d5645a040540b17bfce5ed5bce787722e97f9fac1a9d22b3a9e6e7fa90a565
- id: src-20261125-implementation-plan-261124-v1
  resource: /references/implementation-plan-261124.md
  title: Ninja Motion Lab Implementation Plan 2026-11-24 (implementation-plan-261124-v1)
  content_hash: sha256:5690aa4b0198ff0eb0e1a156b3a6537f153e6ab06166a4b788e883749ba6668a
- id: src-20261125-audit-report-261125-v1
  resource: /references/audit-report-261125.md
  title: Ninja Motion Lab Audit Report 2026-11-25 (audit-report-261125-v1)
  content_hash: sha256:624a46da96eecbdd7619f2b41bbc208d6e6b9212ed13aa5214052693dbd9c790
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:3e3f6e52ae9a430dd4eda6f3e161b5978be9aa43a4750fad31d6183a12b2145f
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - All high-level claims verified against the 5 registered sources (README.md, DevelopmentGuide.md,
    PRD 261124, Implementation Plan 261124, Audit 261125).
  - Cross-links resolve cleanly; no visual image evidence is cited.
---

# Ninja Motion Lab Wiki Overview

**Ninja Motion Lab** (`ninja-motion-lab`, v1.0.0) is a standalone local 3D robot authoring, physics simulation, and hardware-deployment studio for **NinjaRobotPi0** and custom 1–8 servo Raspberry Pi Zero robots.[^src-20261125-readme-v1][^src-20261125-development-guide-v1] It combines a local Python `FastAPI` + `uvicorn` backend running headless `mujoco==3.10.0` on `http://127.0.0.1:8765` with a pre-built static React 19, TypeScript, and Three.js (`@react-three/fiber` / `@react-three/drei`) web studio in `frontend/dist/`, requiring zero Node.js or C++ compiler setup for end users.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

## Core Architecture & Concepts

- [Architecture, Installation & Local Runtime](concepts/architecture-and-runtime.md) — Split FastAPI/static-WebGL design, `install.sh`/`install.ps1` and `run.sh`/`run.ps1` setup, `mujoco==3.10.0` Intel `x86_64` wheel rationale, loopback `Host`/`Origin` guards, and `/ws/sim` broadcasting.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- [3D Robot Builder & MjSpec Compiler](concepts/robot-builder-and-mjspec.md) — Primitives, `TransformControls`, `Snap To`/`Detach`, mandatory BCM GPIO `20–27` servo modal, acyclic tree validation, `MjVfs` STL loading, `compiler.degree = False`, and automatic floor-resting `root_z_m`.[^src-20261125-development-guide-v1]
- [Physics Simulation & Trajectories](concepts/physics-simulation-and-trajectories.md) — `mj_forward` Pose Preview vs. `mj_step` Physics Run (`implicitfast`), `600°/s` S/M/F scheduling, `mjSTATE_INTEGRATION` checkpoints, `RunSupervisor` resource caps, mode-aware `qpos`/`qvel` telemetry, and pass evaluation.[^src-20261125-development-guide-v1]
- [Pi0 Hardware Export & BLE Bridge](concepts/pi0-hardware-and-ble-bridge.md) — BCM GPIO `20–27` pinout, `bleak` GATT `00000001..0004` + IEEE CRC32 chunking, Mock rehearsal, Lockstep Sync, Live Pose Mirror, `save_action`, BLE `chat`, link-loss safety, `.pi0.json`/`.pi0.py` exports, and Pi5 P2 gates.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]
- [MCP AI Tool Integration](concepts/mcp-ai-integration.md) — `cli.py mcp` `stdio` JSON-RPC 2.0 server, `stdout` hygiene, `--setup-mcp` configs for OpenAI Codex, Google Antigravity, and Claude Code, 21 `lab.*` tools, and `.nml_state/staged_ble.json` human confirmation cards.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- [Portable Bundles & Four-Tier Evidence Model](concepts/portable-bundles-and-evidence-model.md) — Atomic `.nml.zip` packaging with size/entry caps and bidirectional SHA-256 verification, plus SHA-256-bound `contract_checked`, `simulation_tested`/`simulation_passed`, `physically_validated`, and `deployed` states.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]
- [Development, Validation & Documentation Sync Workflow](concepts/development-and-docs-sync-workflow.md) — `AGENTS.md`, `CLAUDE.md`, four `.agents/skills/` workflows, backend/frontend QA gates, and mandatory `README.md` + `DevelopmentGuide.md` + `motionlab_wiki` synchronization.[^src-20261125-development-guide-v1]

## Key Entities

- [Pi0 Spider Preset](entities/pi0-spider-preset.md) — 8-DoF quadruped (`pi0_spider`, `root_z_m = 0.049` m) with 20 built-in movements (566 steps) and 8 STL meshes.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]
- [Pi0 Humanoid Preset](entities/pi0-humanoid-preset.md) — 8-DoF biped (`pi0_humanoid`, `root_z_m = 0.094` m) with 37 built-in movements (1,278 steps), 9 STL meshes, and open-loop gait caveats.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- [MG90S Servo Actuators](entities/mg90s-servo-actuators.md) — `mg90s_180` positional and `mg90s_360` continuous-rotation micro-servo geometry, datasheet limits, and calibrated MuJoCo parameters.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

## Analyses & Reconciliations

- [2026-11-25 Audit Remediation Analysis](analyses/audit-261125-remediation.md) — Cross-reference of all 33 audit findings (`D01–D04`, `U01–U04`, `C01–C25`) against implemented code and documentation fixes, plus remaining qualification limits.[^src-20261125-audit-report-261125-v1][^src-20261125-development-guide-v1]
- [Physics Run & Servo Calibration Analysis](analyses/physics-run-servo-calibration.md) — Comparison of the 2026-11-24 initial specification against the calibrated `compiler.degree = False` and MG90S dynamics baseline.[^src-20261125-prd-261124-v1][^src-20261125-development-guide-v1]

## Registered References

- [README.md Reference](references/readme.md) — End-user manual, quickstart, and troubleshooting FAQ (`src-20261125-readme-v1`).[^src-20261125-readme-v1]
- [DevelopmentGuide.md Reference](references/development-guide.md) — Authoritative developer manual and API/MCP/UI specification (`src-20261125-development-guide-v1`).[^src-20261125-development-guide-v1]
- [PRD 2026-11-24 Reference](references/prd-261124.md) — Product requirements baseline superseding the 2026-11-17 draft (`src-20261125-prd-261124-v1`).[^src-20261125-prd-261124-v1]
- [Implementation Plan 2026-11-24 Reference](references/implementation-plan-261124.md) — Five-phase engineering plan and code guide (`src-20261125-implementation-plan-261124-v1`).[^src-20261125-implementation-plan-261124-v1]
- [Audit Report 2026-11-25 Reference](references/audit-report-261125.md) — Independent code, UI, and security audit of commit `0f1fb1c0a5` (`src-20261125-audit-report-261125-v1`).[^src-20261125-audit-report-261125-v1]

[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
[^src-20261125-implementation-plan-261124-v1]: Phased Implementation Plan (`DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md`, staged snapshot `raw/notes/implementation-plan-261124-v1.md`).
[^src-20261125-audit-report-261125-v1]: Audit Report 2026-11-25 (`DevelopmentDoc/NinjaMotionLab_Audit_261125.md`, staged snapshot `raw/notes/audit-report-261125-v1.md`).
