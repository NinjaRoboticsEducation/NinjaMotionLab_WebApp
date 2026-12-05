---
type: Concept
title: Development, Validation & Documentation Sync Workflow
description: Repository instructions (AGENTS.md, CLAUDE.md), four .agents/skills/
  workflows, backend/frontend QA commands, and mandatory README + DevelopmentGuide
  + motionlab_wiki sync.
tags:
- workflow
- documentation-sync
- skills
- agents
- validation
- llmwiki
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
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:e3dd4d50b35353891eb2054f4339995fa802ab9bf08fed7b1ccd234aadb0bf15
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - AGENTS.md/CLAUDE.md entry points, 4 skills, QA commands (42 pytest, 15 vitest),
    raw source map, and 5-step sync checklist match DevelopmentGuide.md Section 6.
---

# Development, Validation & Documentation Sync Workflow

## AI Tool Entry Points & Agent Skills

`DevelopmentGuide.md` Section 6 and `README.md` Section 6 document how **OpenAI Codex**, **Google Antigravity**, and **Claude Code** share one instruction and skill architecture inside `NinjaMotionLab/`:[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

- **Instruction Files:** `AGENTS.md` is the canonical engineering policy loaded by Codex and Antigravity, while `CLAUDE.md` imports `@AGENTS.md` for Claude Code.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- **Four Canonical Skills (`.agents/skills/*/SKILL.md` + `.claude/skills/` wrappers):**
  1. `motionlab-development` — End-to-end feature/fix workflow across backend, frontend, schemas, `MjSpec`, presets, BLE, and MCP, ending with validation and mandatory docs/wiki sync.[^src-20261125-development-guide-v1]
  2. `motionlab-validation` — Focused and full QA verification matrix.[^src-20261125-development-guide-v1]
  3. `motionlab-docs-sync` — Mandatory synchronization across `README.md`, `DevelopmentGuide.md`, and `motionlab_wiki/`.[^src-20261125-development-guide-v1]
  4. `motionlab-wiki-query` — Read-only retrieval via `.venv/bin/llmwiki search` (or `uv run --offline --no-sync llmwiki search`).[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

## Verified QA & Build Matrix

From `NinjaMotionLab/`, backend checks run `.venv/bin/ruff check src tests`, `.venv/bin/ruff format --check src tests`, `.venv/bin/mypy --strict src`, and `.venv/bin/pytest -q` (42 tests covering unit, integration, MCP, BLE mock, and audit regressions).[^src-20261125-development-guide-v1] From `NinjaMotionLab/frontend/`, frontend checks run `npm run lint`, `npx tsc --noEmit`, `npx vitest run` (15 tests), and `npm run build` (updating `frontend/dist/` so FastAPI serves updated assets without Node.js at runtime).[^src-20261125-development-guide-v1]

## Canonical Raw Source Map & Mandatory Sync Checklist

`motionlab_wiki/` is an OKF v0.2 `llmwiki` bundle indexing five active sources (explicitly excluding the superseded `DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md` draft):[^src-20261125-development-guide-v1]

| Repository Original | Wiki Raw Snapshot (`motionlab_wiki/raw/...`) |
| :--- | :--- |
| `README.md` | `raw/articles/readme-v1.md` |
| `DevelopmentGuide.md` | `raw/articles/development-guide-v1.md` |
| `DevelopmentDoc/NinjaMotionLab_PRD_261124.md` | `raw/notes/prd-261124-v1.md` |
| `DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md` | `raw/notes/implementation-plan-261124-v1.md` |
| `DevelopmentDoc/NinjaMotionLab_Audit_261125.md` | `raw/notes/audit-report-261125-v1.md` |

Whenever features, schemas, endpoints, MCP tools, BLE behavior, UI flows, or setup steps change, developers must complete all five steps in the same workflow: (1) update `README.md` and `DevelopmentGuide.md`; (2) copy byte-identical snapshots to `motionlab_wiki/raw/` (incrementing `-v2.md`, `-v3.md`, etc. on updates without mutating registered originals in place) and verify with `cmp -s` and `shasum -a 256`; (3) register/normalize and ingest via `.venv/bin/llmwiki plan validate`, `plan diff`, and `plan apply ... --approve`; (4) run `.venv/bin/llmwiki review prepare` and apply honest `semantic_review` records; and (5) verify 0 errors and 0 warnings with `.venv/bin/llmwiki lint --strict`, `link check`, `index check`, and `search`.[^src-20261125-development-guide-v1]

## Related Pages

- [DevelopmentGuide.md Reference](../references/development-guide.md)
- [README.md Reference](../references/readme.md)
- [MCP AI Tool Integration](mcp-ai-integration.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
