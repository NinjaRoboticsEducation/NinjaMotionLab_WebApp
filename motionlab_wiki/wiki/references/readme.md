---
type: Reference
title: 'Reference: Ninja Motion Lab User Manual (README.md)'
description: Source summary of NinjaMotionLab/README.md covering installation, 3D
  robot building, simulation, BLE operation, 21 MCP tools, and troubleshooting.
resource: urn:llmwiki:source:src-20261125-readme-v1
tags:
- reference
- readme
- installation
- user-manual
- ble
- mcp
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-readme-v1
  resource: urn:llmwiki:source:src-20261125-readme-v1
  title: Ninja Motion Lab User Manual (README.md, v1)
  content_hash: sha256:080fb7628357af9b011ba25ec0994b3deb45754ece962f634775e92153693d76
semantic_review:
  version: 1
  performed_by: ai:gemini-4-hydrogen-high
  performed_at: '2026-11-25T05:24:00Z'
  target_hash: sha256:dd961c008d62a59b73caa504bd452dce71f317b17651ffa2ed0edd200f5bc456
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Accurately summarizes raw/articles/readme-v1.md without overstating user-manual
    scope.
  - Limitations note correctly distinguishes user manual coverage from code-level
    and audit records.
---

# Reference: Ninja Motion Lab User Manual (`README.md`)

## Source Summary

`README.md` (`raw/articles/readme-v1.md`) is the end-user quickstart and operating manual for **Ninja Motion Lab**, explaining how students, makers, educators, and developers install the studio, build custom 3D robots, test movements in MuJoCo, rehearse on the Mock device, run movements over Bluetooth Low Energy (BLE) on `NinjaRobotPi0`, and connect AI coding tools via MCP.[^src-20261125-readme-v1]

## Key Contributions

- **One-Command Installation & Launch:** Documents `./install.sh` / `./run.sh` (macOS/Linux) and `.\install.ps1` / `.\run.ps1` (Windows PowerShell), creating an isolated Python 3.12 `.venv` (~600 MB) with `uv` and `mujoco==3.10.0`, serving `http://127.0.0.1:8765`, and supporting `--headless`, `--port`, `--setup-mcp`, `validate`, `simulate`, and `export`.[^src-20261125-readme-v1]
- **UI Tour & Three End-User Flows:** Walks through the Top Header Bar, 3D Viewport + ViewCube, Left (`Build` / `Movements`) and Right (`Physical Test`) drawers, Flow 1 (custom 3D robot building with the GPIO `20–27` servo modal), Flow 2 (`Pose preview` vs. `Physics run`, `180°` keyframes and `360°` velocity segments, Four-Tier Evidence Badges, and `.pi0.json`/`.pi0.py` exports), and Flow 3 (`.nml.zip` sharing and `New` reset).[^src-20261125-readme-v1]
- **BLE & Mock Rehearsal Guide:** Details `Mock device · Offline rehearsal`, hardware BLE scan/connect, `Review Passing Run`, Lockstep Sync (`Run on Robot`), `Live Pose Mirror`, `Save to NinjaAgent`, MCP staged **Approve / Reject** cards (`.nml_state/staged_ble.json`), `NinjaAgent Chat`, Emergency `Stop` (`Esc` / `Ctrl+.`), and `Unknown — Link Lost` recovery.[^src-20261125-readme-v1]
- **MCP & Knowledge Base Setup:** Documents `./run.sh --setup-mcp` configs for OpenAI Codex, Google Antigravity, and Claude Code, lists all 21 `lab.*` tools, and points developers to `AGENTS.md`, `CLAUDE.md`, `.agents/skills/`, `motionlab_wiki/` read-only queries, and [DevelopmentGuide.md](development-guide.md).[^src-20261125-readme-v1]
- **Appendix References:** Provides the troubleshooting FAQ (including external 5V servo power + common GND), GPIO `20–27` pinout (with buzzer `GPIO 18` and display `GPIO 14/15/12` exclusions), keyboard shortcuts, and `.nml.zip` archive layout.[^src-20261125-readme-v1]

## Limitations

`README.md` is a user-facing manual rather than a formal code verification log; internal module signatures and test inventories live in [DevelopmentGuide.md](development-guide.md), and historical defects are tracked in [Audit Report 2026-11-25](audit-report-261125.md).[^src-20261125-readme-v1] See [Wiki Overview](../overview.md) for cross-links across the knowledge base.[^src-20261125-readme-v1]

[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
