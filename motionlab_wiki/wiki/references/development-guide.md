---
type: Reference
title: 'Reference: Ninja Motion Lab Technical Developer Guide (DevelopmentGuide.md)'
description: Source summary of DevelopmentGuide.md covering system architecture, MuJoCo
  3.10.0 compilation, REST/WS/MCP/BLE contracts, CSS design tokens, and docs/wiki
  sync rules.
resource: urn:llmwiki:source:src-20261125-development-guide-v1
tags:
- reference
- development-guide
- architecture
- api
- mcp
- ble
- docs-sync
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-development-guide-v1
  resource: urn:llmwiki:source:src-20261125-development-guide-v1
  title: Ninja Motion Lab Technical Developer Guide (DevelopmentGuide.md, v1)
  content_hash: sha256:b934377b66ae29ab55284156b04ac0e490c0adc3579fc1d91f2bfd1429c2286c
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:33cbeb1cd032f5dfe1c79e2fe6780bfcb6d7041eb5138389775f7b6381b87593
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Accurately summarizes raw/articles/development-guide-v1.md including verified
    constants, endpoints, MCP tools, and Section 6 sync rules.
---

# Reference: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`)

## Source Summary

`DevelopmentGuide.md` (`raw/articles/development-guide-v1.md`) is the engineering manual for Ninja Motion Lab v1.0.0 (`nml.assembly/1.0`, `nml.movement/1.0`, `nml.profile/1.0`, `nml.config/1.0`, `nml.job/1.0`, `nml.result/1.0`, `nml.package/1.0`), verified directly against the implemented repository.[^src-20261125-development-guide-v1]

## Key Contributions

- **MuJoCo 3.10.0 & Builder Internals:** Documents why `mujoco==3.10.0` is pinned, `compiler.degree = False` in both `compile_assembly()` and `_build_mg90s_subspec()`, `_compute_min_geom_z` automatic floor placement, `MjVfs` mesh loading, `mjSTATE_INTEGRATION` checkpoints, calibrated MG90S parameters (`MG90S_ARMATURE = 5e-5`, `MG90S_PASSIVE_DAMPING = 0.001`, `MG90S_180_KP = 3.5`, `MG90S_180_DAMPRATIO = 0.6`), and the measured `20.9x` RTF benchmark.[^src-20261125-development-guide-v1]
- **Four-Tier Evidence & Contracts:** Defines exact SHA-256-bound transitions for `contract_checked`, `simulation_tested`/`simulation_passed`, `physically_validated`, and `deployed`, plus assembly-aware movement validation and `.nml.zip` resource/checksum enforcement.[^src-20261125-development-guide-v1]
- **Transport, BLE & MCP Specifications:** Enumerates the complete repository tree, all REST endpoints and `WS /ws/sim` guards, all 21 `lab.*` MCP tools with `StagedBleStore` (`.nml_state/staged_ble.json`), `BleManager` pre-TX waiters and `unknown_link_lost` handling, and little-endian CRC32 BLE packet layouts.[^src-20261125-development-guide-v1]
- **Frontend & QA Guide:** Documents `--nml-*` WCAG 2.2 AA design tokens, responsive drawer breakpoints, Z-up Three.js rendering (`THREE.Object3D.DEFAULT_UP.set(0, 0, 1)`), 15 PNG icons, and backend/frontend QA commands (`ruff`, `mypy --strict`, `pytest`, `eslint`, `tsc --noEmit`, `vitest`, `vite build`).[^src-20261125-development-guide-v1]
- **Section 6 Sync Policy:** Defines Codex, Antigravity, and Claude Code entry points, the four `.agents/skills/` workflows, the canonical raw source map for `motionlab_wiki/raw/`, and the mandatory documentation + wiki synchronization checklist.[^src-20261125-development-guide-v1]

## Limitations

As an implementation reference, `DevelopmentGuide.md` records post-remediation verified behavior rather than pre-remediation defect history (captured in [Audit Report 2026-11-25](audit-report-261125.md)) or early product rationale (captured in [PRD 2026-11-24](prd-261124.md)).[^src-20261125-development-guide-v1] See [Wiki Overview](../overview.md) and [User Manual](readme.md).[^src-20261125-development-guide-v1]

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
