---
name: motionlab-wiki-query
description: Read-only query workflow for answering Ninja Motion Lab architecture, MG90S/MuJoCo, BLE, MCP, audit, or troubleshooting questions from the bundled motionlab_wiki/ OKF v0.2 knowledge base.
---

# Query Ninja Motion Lab Wiki

This workflow is strictly read-only. Never modify `motionlab_wiki/raw/` or `motionlab_wiki/wiki/` during a query task.

1. **Search the Bundled Wiki:**
   Read [motionlab_wiki/AGENTS.md](../../../motionlab_wiki/AGENTS.md) and [wiki-query](../../../motionlab_wiki/.agents/skills/wiki-query/SKILL.md). From `NinjaMotionLab/motionlab_wiki/`, run:
   ```bash
   .venv/bin/llmwiki search "<topic or keyword>"
   # or: uv run --offline --no-sync llmwiki search "<topic or keyword>"
   ```
2. **Inspect Curated Pages, Provenance & Review Status:**
   Open matching pages under `motionlab_wiki/wiki/` (`overview.md`, `concepts/`, `entities/`, `references/`, `analyses/`) and follow standard Markdown links. Inspect each page's frontmatter `sources` hashes, `status`, and `semantic_review` state. Check freshness or review concerns before trusting a claim.
3. **Fallback to Raw Snapshots or Verified Code:**
   If curated pages do not yet cover a topic, read the mapped raw snapshot under [motionlab_wiki/raw](../../../motionlab_wiki/raw) or its original using the canonical source map in [DevelopmentGuide.md Section 6.2](../../../DevelopmentGuide.md#62-canonical-raw-source-map-motionlab_wikiraw). Verify technical claims against live source under `src/ninja_motion_lab/`, `frontend/src/`, and `tests/`.
4. **Cite Local Pages & Source IDs:**
   Cite every answer with the local wiki page paths, source IDs (`[^source_id]`), and any observed gaps or unreviewed claims.
