---
type: Analysis
title: 'Analysis: 2026-11-25 Audit Remediation & Remaining Gates'
description: Traces all 33 findings (D01-D04, U01-U04, C01-C25) from the 2026-11-25
  audit against the implemented fixes documented in DevelopmentGuide.md and README.md.
tags:
- analysis
- audit
- remediation
- safety
- evidence
- ble
- mcp
status: stable
generated:
  by: ai:gemini-4-hydrogen-high
  at: '2026-11-25T05:20:00Z'
sources:
- id: src-20261125-audit-report-261125-v1
  resource: /references/audit-report-261125.md
  title: Ninja Motion Lab Audit Report 2026-11-25 (audit-report-261125-v1)
  content_hash: sha256:624a46da96eecbdd7619f2b41bbc208d6e6b9212ed13aa5214052693dbd9c790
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
  target_hash: sha256:06457106e6c20852ba4e7854e7ee548d930069c7bee6102c91d9a1786e17732d
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - Traces D01-D04, U01-U04, and C01-C25 against DevelopmentGuide.md and README.md
    fixes while honestly preserving hardware and cross-platform qualification caveats.
---

# Analysis: 2026-11-25 Audit Remediation & Remaining Gates

## Question

How do the 33 findings (`D01–D04`, `U01–U04`, `C01–C25`) identified in [Audit Report 2026-11-25](../references/audit-report-261125.md) map to the remediated architecture documented in [DevelopmentGuide.md](../references/development-guide.md) and [README.md](../references/readme.md), and which release gates remain outside local mock/unit evidence?[^src-20261125-audit-report-261125-v1][^src-20261125-development-guide-v1]

## Analysis

### 1. Physical Safety & BLE Hardening (`C03–C06`, `C20`, `C25`)

- **Stop-Before-Broadcast (`C03`):** `POST /api/ble/stop` now awaits `state.ble.stop()` before stopping simulation and broadcasting, while `PoseBroadcaster` isolates slow WebSocket clients with a `0.25 s` timeout.[^src-20261125-development-guide-v1]
- **Live Pose Mirror Validation (`C04`):** `BleManager.mirror_pose` rejects non-finite/out-of-range angles (`[-90, 90]`), unassigned or `mg90s_360` pins, calibration violations, and failing `evaluate_pins()` compatibility.[^src-20261125-development-guide-v1]
- **ACK Waiters & Link-Loss (`C05`, `C06`, `C20`):** `run_lockstep_simulation`, `save_action`, and `chat` pre-register correlation futures/events before transmit, require `action_save_status` ACK for `deployed=True`, protect terminal states in `_on_notify`, and wire `BleakClient(..., disconnected_callback=...)` to set `unknown_link_lost`, cancel playback, and lock controls.[^src-20261125-development-guide-v1]
- **`360°` Calibration Alignment (`C25`):** `export_pi0_360_python` consumes `ServoCalibration360` (`stop_pulse_us`, `spin_polarity`, `max_rad_s`) and emits `servo.json`, while live BLE execution verifies Pi0 `center_pulse == stop_pulse_us`.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

### 2. Evidence Integrity & Simulation Contracts (`D01–D03`, `C01`, `C11–C12`, `C17–C19`, `C21–C22`)

- **Hash-Bound Evidence & Pass Criteria (`D01`, `D03`, `C01`):** `EvidenceState` binds runs to `(assembly_sha256, movement_sha256)`; `evaluate_simulation_pass` distinguishes `Sim: passed` from `Sim: failed`; `POST /api/movements` reloads `state.scheduler`; `physically_validated` requires `simulation_passed` + `/physical-validation`; `deployed` requires live BLE run or `save_action` ACK.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- **MCP Staging & Resource Caps (`D02`, `C11`, `C12`, `C19`, `C22`):** `StagedBleStore` (`.nml_state/staged_ble.json`) bridges MCP to `RightPanel.tsx` Approve/Reject cards; `LabToolContext.run_simulation` passes `timestep_s` into `compile_assembly()`, steps in bounded cancellable chunks honoring `max_sim_time_s` and `record_output_bytes()`, and preserves terminal job states on `cancel_job`.[^src-20261125-development-guide-v1]
- **Assembly-Aware Validation & Telemetry (`C17`, `C18`, `C21`):** `validate_movement_against_assembly` rejects unmapped/wrong-mode pins and out-of-range angles; `/api/sim/load` returns `404` on unknown IDs; `HeadlessMuJoCoRunner` separates positional `rmse_rad` (`qpos`) from continuous `vel_rmse_rad_s` (`qvel`).[^src-20261125-development-guide-v1]

### 3. Builder, Project Packaging, Security & UI Fixes (`D04`, `U01–U04`, `C02`, `C07–C10`, `C13–C16`, `C23–C24`)

- **3D Rendering, Detach & Calibration (`C02`, `C10`, `C13`, `C15`, `U01–U04`):** `Viewport.tsx` uses live `snapshot.bodies` when `!(leftPanel === 'build' && isSimIdle)`; `PrimitiveMesh` aligns cylinders/capsules internally; `detach` composes `THREE.Matrix4` world transforms; `calibrationFieldErrors()` mirrors backend bounds; `KeyframeModal` authors `360°` velocity segments; `design-system.css` updates button colors to `>= 4.6:1` WCAG AA contrast; `layout.css` + `uiStore.ts` handle narrow breakpoints and single-drawer auto-collapse.[^src-20261125-development-guide-v1]
- **Packaging & Loopback Security (`C07–C09`, `C14`, `C16`, `C23–C24`):** `/api/package/import` enforces `25 MiB` / `64 MiB` / `256` entry caps, bidirectional SHA-256 checksums, `model.xml`/`assets/*` restoration, and atomic workspace replacement; `/api/package/export` supports presets; `server/app.py` enforces loopback `Host` and WebSocket `Origin` checks before `accept()`; `D04` test inventories are updated in `DevelopmentGuide.md` and `tests/integration/test_audit_261125_regressions.py`.[^src-20261125-development-guide-v1]

## Conclusion

The registered sources confirm that all 33 code, UI, evidence, security, and documentation defects from the 2026-11-25 audit have documented fixes and regression coverage (`42` pytest + `15` Vitest checks in `DevelopmentGuide.md`).[^src-20261125-development-guide-v1][^src-20261125-audit-report-261125-v1] However, per [Audit Report 2026-11-25](../references/audit-report-261125.md) limitations, passing mocked/local suites does not by itself verify supervised physical `NinjaRobotPi0` BLE trials across CoreBluetooth/WinRT/BlueZ or clean-host multi-OS installer/second-machine runs until executed on target hardware.[^src-20261125-audit-report-261125-v1]

[^src-20261125-audit-report-261125-v1]: Audit Report 2026-11-25 (`DevelopmentDoc/NinjaMotionLab_Audit_261125.md`, staged snapshot `raw/notes/audit-report-261125-v1.md`).
[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
