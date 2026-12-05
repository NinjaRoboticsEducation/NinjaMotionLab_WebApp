---
type: Concept
title: NinjaRobotPi0 Hardware Export & BLE Bridge
description: BCM GPIO 20-27 allowlist, GATT UUIDs and CRC32 chunking, Mock rehearsal,
  Lockstep Sync, Live Pose Mirror, save_action, NinjaAgent chat, link-loss safety,
  and Pi0 exports.
tags:
- ble
- bluetooth
- bleak
- pi0
- gpio
- export
- ninjaagent
- pi5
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
  target_hash: sha256:3b1ee8ba3125da289fb7927db29457ad27742cec7809dd925c1621d0c0d6c499
  result: passed
  checks:
    source_support: passed
    contradictions: passed
    limitations: passed
    claim_strength: passed
    visual_evidence: not_applicable
  notes:
  - GPIO 20-27 allowlist, GATT UUIDs, CRC32 framing, BleManager safety hardening,
    stock BLE chat limitation, 360 gating, and Pi5 5-gate lock match registered sources.
  - Live hardware BLE behavior reflects documented code/contracts; supervised multi-OS
    physical Pi0 qualification remains an external hardware gate.
---

# `NinjaRobotPi0` Hardware Export & BLE Bridge

## BCM GPIO `20–27` Allowlist & Peripheral Exclusions

Every servo in Ninja Motion Lab maps to one unique BCM GPIO pin in `20..27` (`40-pin` header pins `38, 40, 15, 16, 18, 22, 37, 13`), preventing collisions with Pi0's buzzer (`GPIO 18`, header pin `12`) and display (`DC=14`, `RST=15`, `BLK=12`, header pins `8, 10, 32`).[^src-20261125-readme-v1][^src-20261125-development-guide-v1] On connection, `check_pi0_gpio_compatibility()` (`ble/sync_runner.py`) checks that `required_servo_pins` is a subset of `robot_info.hardware_configuration.servos.gpio_pins` and has zero overlap with buzzer/display pins.[^src-20261125-development-guide-v1]

## BLE GATT Contract & IEEE CRC32 Chunking

Matching `NinjaRobotPi0/ninja_ble`, `ble/chunker.py` connects via `bleak` across CoreBluetooth (macOS), WinRT (Windows), and BlueZ (Linux) using Service `00000001-710e-4a5b-8d75-3e5b444bc3cf`, `CHAR_COMMAND` (`00000002-...`), `CHAR_RESPONSE` (`00000003-...`), and `CHAR_STATUS` (`00000004-...`):[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

- **Single-Packet Mode:** UTF-8 JSON payloads `<= 500 B` (inbound) or `<= 160 B` (outbound) not starting with `0x01..0x03` transmit directly without chunking.[^src-20261125-development-guide-v1]
- **Chunked Mode:** Larger payloads use `0x01` `HEADER` (`15 B`, `<BIHII` with IEEE CRC32 and length), `0x02` `DATA` (`500 B` inbound / `160 B` outbound chunks), and `0x03` `EOF` (`7 B`, `<BIH`), reassembled by `OutboundNotifyReassembler` with a `30.0 s` timeout.[^src-20261125-development-guide-v1]

## Mock Rehearsal & Four BLE Workflows

`BleManager` (`ble/client.py`) prepends `mock-pi0` (`Mock device · Offline rehearsal`) in `scan()` so users can practice every workflow without physical hardware; mock mode never grants `physically_validated` or `deployed`.[^src-20261125-development-guide-v1][^src-20261125-readme-v1] On real `bleak` connections:

1. **Lockstep Sequence Sync (`Run on Robot`):** Requires `user_confirmed=True`, verifies `robot_info` `center_pulse == stop_pulse_us` for `360°` servos, pre-registers `_started_events[req_id]` **before** transmitting `execute` (`explain: false`), triggers synchronized MuJoCo playback on `execution_status: "started"`, and marks `deployed=True` only on live BLE completion.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
2. **Live Pose Mirror (`/api/ble/mirror`):** Validates finite `[-90, 90]` angles, assembly-assigned `mg90s_180` pins (blocking `360°` and unmapped pins), `cal_180` bounds, and `evaluate_pins()` compatibility before sending `< 500 B` `move_pins` packets.[^src-20261125-development-guide-v1]
3. **Teach `NinjaAgent` (`save_action`):** Pre-registers `_save_futures[req_id]` before sending and waits up to `10.0 s` for a confirmed `action_save_status` acknowledgement before setting `deployed=True`.[^src-20261125-development-guide-v1]
4. **`NinjaAgent` Chat (`chat`):** Pre-registers `_chat_futures[req_id]` and surfaces `STOCK_PI0_CHAT_NOTE` explaining that unmodified stock `NinjaRobotPi0` (`dispatcher.py`) replies with text over BLE without executing `action_plan` (an optional additive `dispatcher.py` enhancement is documented in `DevelopmentGuide.md` Section 3.4).[^src-20261125-development-guide-v1][^src-20261125-prd-261124-v1]

- **Emergency Stop & Link-Loss Safety:** `POST /api/ble/stop` (`Esc` / `Ctrl+.`) dispatches BLE `stop` **first** before stopping simulation playback and broadcasting to WebSocket clients.[^src-20261125-development-guide-v1] `BleakClient(..., disconnected_callback=...)` sets `execution_status = "unknown_link_lost"`, cancels active playback and pending futures, locks physical/mirror/approve controls, and disables silent auto-resume.[^src-20261125-development-guide-v1][^src-20261125-readme-v1]

## Pi0 Export Formats & Pi5 P2 Gate

- **`180°` Positional Export (`export_pi0_pair`):** Emits paired `<id>.pi0.json` (`movements` + `movement_robot_types`) and `<id>.pi0.py` (`SafeExecutor` script using `check_stop()` and `robot.servos.move_pins(...)` with `VERIFIED_PI0_EASINGS` and `force=True`).[^src-20261125-development-guide-v1]
- **Gated `360°` Export:** `.pi0.json` is blocked with `422 unsupported_control_mode` for `360°` tracks; with `confirm_360_calibrated=True`, `export_pi0_360_python()` + `build_pi0_360_calibration_json()` emit a `.pi0.py` script (`move_all_angles`, `sleep`, `finally:` `0.0` stop) and companion `servo.json` (`center_pulse = stop_pulse_us`, `spin_polarity`, `max_rad_s`).[^src-20261125-development-guide-v1][^src-20261125-readme-v1]
- **`NinjaRobotPi5` Lock (P2):** Pi5 export (`gpio12`, `gpio13`, `hat_pwm0`–`hat_pwm15`) remains locked (`unsupported_target`) behind five mandatory gates because Pi5's `servo.move` v1.0.0 is single-endpoint with a 10 s timeout.[^src-20261125-prd-261124-v1][^src-20261125-development-guide-v1]

## Related Pages

- [Physics Simulation & Trajectories](physics-simulation-and-trajectories.md)
- [MCP AI Tool Integration](mcp-ai-integration.md)
- [2026-11-25 Audit Remediation Analysis](../analyses/audit-261125-remediation.md)

[^src-20261125-development-guide-v1]: Ninja Motion Lab Technical Developer Guide (`DevelopmentGuide.md`, staged snapshot `raw/articles/development-guide-v1.md`).
[^src-20261125-readme-v1]: Ninja Motion Lab User Manual (`README.md`, staged snapshot `raw/articles/readme-v1.md`).
[^src-20261125-prd-261124-v1]: Product Requirements Document (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md`, staged snapshot `raw/notes/prd-261124-v1.md`).
