---
type: Concept
title: MCP AI Coding Tool Integration
description: Local stdio JSON-RPC 2.0 MCP server, stdout hygiene, --setup-mcp configurations
  for OpenAI Codex, Google Antigravity, and Claude Code, 21 lab.* tools, and shared
  BLE staging.
tags:
- mcp
- ai
- codex
- antigravity
- claude-code
- stdio
- staged-ble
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
  target_hash: sha256:9c8e1efc3f05bd06da82be6ee41cbff3b7d9f742c85e858306e8730188699c53
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - MCP stdio stdout hygiene, 3-client --setup-mcp configs, 21 lab.* tools, and StagedBleStore
    (.nml_state/staged_ble.json) approval boundary match registered sources.
---

# MCP AI Coding Tool Integration

## Local `stdio` Server & `stdout` Hygiene

Ninja Motion Lab exposes its builder, simulation, export, and safe hardware-staging capabilities over the Model Context Protocol (`MCP`) via `python -m ninja_motion_lab.cli mcp` (`src/ninja_motion_lab/mcp_server/server.py`).[^src-20261125-development-guide-v1] Because `stdio` transport uses newline-delimited JSON-RPC 2.0 on `stdout`, `create_mcp_server()` invokes `_configure_stderr_logging()` (`logging.basicConfig(stream=sys.stderr, level=logging.WARNING, force=True)`) before creating `MCPServer("ninja-motion-lab")` so `stdout` carries pure JSON-RPC only.[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1] All 21 `lab.*` tools derive Draft 2020-12 schemas from PEP 484 type annotations.[^src-20261125-development-guide-v1]

## One-Command Client Configuration (`--setup-mcp`)

Running `./run.sh --setup-mcp` (macOS/Linux) or `.\run.ps1 -SetupMcp` (Windows) executes `generate_mcp_configs()` (`mcp_server/config_gen.py`) to write ready-to-use configs pointing to the `.venv` Python interpreter:[^src-20261125-readme-v1][^src-20261125-development-guide-v1]

| AI Coding Client | Generated Config File | Key Details |
| :--- | :--- | :--- |
| **OpenAI Codex** | `.codex/config.toml` | `[mcp_servers.ninja_motion_lab]`, `startup_timeout_sec = 10`, `tool_timeout_sec = 120` |
| **Google Antigravity** | `.agents/mcp_config.json` | `{"mcpServers": {"ninja-motion-lab": ...}}` |
| **Claude Code** | `.mcp.json` | Uses `${CLAUDE_PROJECT_DIR:-.}/.venv/bin/python` on POSIX (or `.venv\Scripts\python.exe` on Windows) |

## Complete `lab.*` Tool Surface (21 Tools)

`LabToolContext` (`mcp_server/tools.py`) implements all 21 tools across five groups:[^src-20261125-readme-v1][^src-20261125-development-guide-v1]

1. **Discovery & Catalog:** `lab.list_profiles`, `lab.list_modules`.[^src-20261125-development-guide-v1]
2. **3D Builder & Compile:** `lab.validate_assembly`, `lab.save_assembly_revision`, `lab.compile_robot`.[^src-20261125-development-guide-v1]
3. **Movements & Export:** `lab.import_movement`, `lab.save_movement_revision`, `lab.validate_movement`, `lab.export_movement`.[^src-20261125-development-guide-v1]
4. **Simulation & Metrics:** `lab.configure_simulation` (honoring `timestep_s` at `compile_assembly()`), `lab.run_simulation` (bounded chunked stepping, `record_output_bytes()` budget enforcement, `evaluate_simulation_pass()`), `lab.get_job`, `lab.cancel_job` (cooperative `RunSupervisor.cancel()` preserving terminal states), `lab.get_result`, `lab.compare_results`.[^src-20261125-development-guide-v1]
5. **Safe Hardware Staging:** `lab.get_device_status`, `lab.prepare_physical_test`, `lab.get_physical_test`, `lab.stop_physical_test`, `lab.stage_save_action`, `lab.send_agent_chat`.[^src-20261125-development-guide-v1]

## Human-Confirmed BLE Staging Queue (`.nml_state/staged_ble.json`)

AI assistants cannot actuate real motors directly.[^src-20261125-readme-v1] `lab.prepare_physical_test` and `lab.stage_save_action` write records with `status: "awaiting_human_confirmation"` into `StagedBleStore` (`.nml_state/staged_ble.json`, overrideable via `NML_STATE_DIR`, capped at `MAX_STAGED_ITEMS = 50`, written atomically with `os.replace`).[^src-20261125-development-guide-v1] `RightPanel.tsx` polls `/api/ble/staged` and displays **Approve / Reject** cards requiring `user_confirmed=true` on `/api/ble/staged/{item_id}/approve`.[^src-20261125-development-guide-v1]

## Related Pages

- [Pi0 Hardware Export & BLE Bridge](pi0-hardware-and-ble-bridge.md)
- [Development, Validation & Documentation Sync Workflow](development-and-docs-sync-workflow.md)
- [2026-11-25 Audit Remediation Analysis](../analyses/audit-261125-remediation.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
