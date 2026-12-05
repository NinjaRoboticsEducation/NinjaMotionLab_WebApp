---
name: motionlab-docs-sync
description: Mandatory workflow to synchronize README.md, DevelopmentGuide.md, byte-identical raw snapshots, llmwiki plans, semantic reviews, and strict wiki lint whenever Ninja Motion Lab changes.
---

# Synchronize Documentation & Motion Lab LLM Wiki

Follow [DevelopmentGuide.md Section 6](../../../DevelopmentGuide.md#6-project-instructions-agent-skills--llm-wiki-synchronization). Whenever any feature, schema, REST/WebSocket endpoint, MCP tool, BLE protocol behavior, UI flow, or setup step changes in `NinjaMotionLab/`, complete **all** steps below in the same workflow (never as an optional follow-up):

1. **Update Canonical Manuals First:**
   - Update `README.md` for user-facing installation, UI flows, BLE safety, MCP usage, or troubleshooting.
   - Update `DevelopmentGuide.md` for architecture, `src/ninja_motion_lab/` layout, schemas, API/MCP tables, MG90S/MuJoCo parameters, or QA commands.
2. **Copy Byte-Identical Raw Snapshots into `motionlab_wiki/raw/`:**
   Use the canonical raw source map in [DevelopmentGuide.md Section 6.2](../../../DevelopmentGuide.md#62-canonical-raw-source-map-motionlab_wikiraw):
   - `README.md` -> `motionlab_wiki/raw/articles/readme-v1.md` (increment to `-v2.md`, `-v3.md`, ... when updating an already-registered snapshot; never mutate an already-registered raw snapshot in place)
   - `DevelopmentGuide.md` -> `motionlab_wiki/raw/articles/development-guide-v1.md`
   - `DevelopmentDoc/NinjaMotionLab_PRD_261124.md` -> `motionlab_wiki/raw/notes/prd-261124-v1.md`
   - `DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md` -> `motionlab_wiki/raw/notes/implementation-plan-261124-v1.md`
   - `DevelopmentDoc/NinjaMotionLab_Audit_261125.md` -> `motionlab_wiki/raw/notes/audit-report-261125-v1.md`
   - Keep `DevelopmentDoc/NinjaMotionLab_PRD_revised_261117.md` excluded (superseded pre-rebuild draft).
   Verify exact byte equality on every staged pair:
   ```bash
   cmp -s <original> <raw_snapshot> && shasum -a 256 <original> <raw_snapshot>
   ```
3. **Register, Plan & Ingest in `motionlab_wiki/`:**
   Follow [motionlab_wiki/AGENTS.md](../../../motionlab_wiki/AGENTS.md) and [wiki-ingest](../../../motionlab_wiki/.agents/skills/wiki-ingest/SKILL.md) from `NinjaMotionLab/motionlab_wiki/`:
   ```bash
   .venv/bin/llmwiki doctor
   .venv/bin/llmwiki source add <raw_relpath>
   .venv/bin/llmwiki source status
   .venv/bin/llmwiki source normalize <source_id>   # if needed
   .venv/bin/llmwiki plan validate .llmwiki/plans/<plan>.yaml
   .venv/bin/llmwiki plan diff .llmwiki/plans/<plan>.yaml
   .venv/bin/llmwiki plan apply .llmwiki/plans/<plan>.yaml --approve
   ```
4. **Run Semantic Review:**
   Follow [wiki-review](../../../motionlab_wiki/.agents/skills/wiki-review/SKILL.md): run `.venv/bin/llmwiki review prepare <page>` on every created or updated sourced page, verify claims honestly against the registered source snapshot, and apply a validated v2 plan recording `semantic_review` (identifying the actor honestly; never fabricate `human:` verification events).
5. **Verify Strict Wiki Health & Retrieval:**
   ```bash
   .venv/bin/llmwiki lint --strict
   .venv/bin/llmwiki link check
   .venv/bin/llmwiki index check
   .venv/bin/llmwiki search "<changed topic>"
   ```
   Confirm `0` errors and `0` warnings under `--strict` and report all checks run.
