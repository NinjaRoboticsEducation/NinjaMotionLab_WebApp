---
type: Concept
title: Portable .nml.zip Bundles & Four-Tier Evidence Model
description: Atomic .nml.zip archive structure, resource limits, ZipSlip/symlink/checksum
  validation, and SHA-256-bound Four-Tier Artifact Evidence transitions.
tags:
- nml-zip
- packaging
- evidence
- sha256
- security
- validation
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
  target_hash: sha256:e00580ade0ea86e2bc08e34ade9b6268b8961326faeb167616afc34646134d70
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - .nml.zip archive caps, bidirectional SHA-256 verification, atomic workspace replacement,
    and Four-Tier Evidence transitions match DevelopmentGuide.md and README.md.
---

# Portable `.nml.zip` Bundles & Four-Tier Evidence Model

## Portable `.nml.zip` Archive Contract

`exporters/package_io.py` and `server/app.py` package complete custom robots or built-in presets (`pi0_spider`, `pi0_humanoid`) into single-file `.nml.zip` archives containing `manifest.json` (`schema_version: "nml.package/1.0"`), `robot.nml.json` (`nml.assembly/1.0`), `model.xml` (MJCF), `movements/*.movement.json` (`nml.movement/1.0`), optional `exports/*` and `assets/*`, and `preview.png`.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

- **Write Safety (`write_nml_bundle`):** Computes SHA-256 digests for all entries into `manifest.json`, writes to a temporary file via `tempfile.mkstemp`, and swaps atomically via `os.replace`.[^src-20261125-development-guide-v1]
- **Read & Import Safety (`read_nml_bundle_bytes` + `/api/package/import`):** Enforces `MAX_ARCHIVE_COMPRESSED_BYTES = 25 MiB`, `MAX_ARCHIVE_UNCOMPRESSED_BYTES = 64 MiB`, and `MAX_ARCHIVE_ENTRIES = 256`; rejects symlinks, duplicate names, and ZipSlip traversal paths; enforces bidirectional SHA-256 manifest coverage (`declared_members == non_manifest_members`); validates `model.xml`, `assets/*`, `compile_assembly()`, and all movements in memory before atomically replacing `custom_assembly`, `movements["custom_assembly"]`, and `custom_assets`.[^src-20261125-development-guide-v1]
- **Clean Workspace Reset (`POST /api/project/new`):** Stops playback, clears custom assembly/movements/assets, and resets the active profile to `pi0_spider`.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

## Four-Tier Artifact Evidence Model

Defined in `src/ninja_motion_lab/__init__.py` (`EVIDENCE_TIERS`) and `schemas/movement.py` (`EvidenceState`), every movement tracks four separate verification states tied to `assembly_sha256` and `movement_sha256`, never collapsed into one generic "Safe" badge:[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

| Tier | Field(s) | UI Badge | Exact Transition Rule |
| :--- | :--- | :--- | :--- |
| **1. Contract** | `contract_checked` | `Contract: checked` | Validated against `nml.movement/1.0`, `validate_movement_against_assembly`, and Pi0 schedule compilation. |
| **2. Simulation** | `simulation_tested`, `simulation_passed` | `Sim: untested` / `tested` / `passed` / `failed` | Bounded `physics_run` sets `simulation_tested` only if `(assembly_sha256, movement_sha256)` still match; `simulation_passed` requires `complete=True`, `fell_over=False`, `max_tilt_rad <= fall_tilt_threshold_rad`, and finite metrics. |
| **3. Physical** | `physically_validated` | `Physical: validated` / `unvalidated` | Set only via explicit `POST /api/movements/{id}/physical-validation` when `simulation_passed=True` for current hashes; never set by `mock-pi0`. |
| **4. Deployed** | `deployed` | `Deployed: yes` / `no` | Set only on live `mode == "ble"` `/api/ble/run` completion or `/api/ble/save-action` `action_save_status` ACK; never set by offline file export or `mock-pi0`. |

Editing an assembly or saving a movement recomputes the SHA-256 digests and resets `simulation_tested`, `simulation_passed`, `physically_validated`, and `deployed` to `False`.[^src-20261125-development-guide-v1]

## Related Pages

- [Architecture, Installation & Local Runtime](architecture-and-runtime.md)
- [Physics Simulation & Trajectories](physics-simulation-and-trajectories.md)
- [2026-11-25 Audit Remediation Analysis](../analyses/audit-261125-remediation.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
