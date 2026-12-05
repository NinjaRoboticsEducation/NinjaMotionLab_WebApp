"""BLE CRC32 chunking, GPIO preflight, and Mock Device Offline Rehearsal tests."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from ninja_motion_lab.ble.chunker import (
    OutboundNotifyReassembler,
    encode_ble_command,
    encode_outbound_notify,
)
from ninja_motion_lab.ble.sync_runner import (
    check_pi0_gpio_compatibility,
    verify_pi0_gpio_compatibility,
)
from ninja_motion_lab.server.app import create_app


def test_ble_single_packet_and_crc32_chunking() -> None:
    small = b'{"type":"stop"}'
    assert encode_ble_command(small, transfer_id=1) == [small]

    large = b'{"code":"' + b"x" * 1100 + b'"}'
    pkts = encode_ble_command(large, transfer_id=42)
    assert len(pkts) == 1 + 3 + 1  # HEADER + 3 DATA (500, 500, ~112) + EOF
    assert pkts[0][0] == 0x01
    assert pkts[-1][0] == 0x03

    # Test 160B outbound notify reassembly round-trip
    out_pkts = encode_outbound_notify(large, transfer_id=99)
    reasm = OutboundNotifyReassembler()
    assembled = None
    for p in out_pkts:
        assembled = reasm.feed(p)
    assert assembled == large

    # Corrupted byte triggers CRC32 error
    bad_pkts = list(out_pkts)
    corrupted = bytearray(bad_pkts[1])
    corrupted[-1] ^= 0xFF
    bad_pkts[1] = bytes(corrupted)
    reasm2 = OutboundNotifyReassembler()
    with pytest.raises(ValueError, match="CRC32"):
        for p in bad_pkts:
            reasm2.feed(p)


def test_robot_info_gpio_subset_and_peripheral_collision() -> None:
    info = {
        "hardware_configuration": {
            "servos": {"gpio_pins": [20, 21, 22, 23]},
            "buzzer": {"pin": 18},
            "display": {"dc": 24, "rst": 15, "blk": 12},
        }
    }
    ok_rep = check_pi0_gpio_compatibility(info, {20, 21})
    assert ok_rep.compatible is True

    bad_rep = check_pi0_gpio_compatibility(info, {20, 24, 25})
    assert bad_rep.compatible is False
    assert bad_rep.missing_pins == [24, 25]
    assert bad_rep.collisions == [24]

    with pytest.raises(ValueError, match="lacks required servo GPIO"):
        verify_pi0_gpio_compatibility(info, {20, 25})


def test_mock_device_offline_rehearsal_via_api() -> None:
    client = TestClient(create_app(), base_url="http://127.0.0.1:8765")

    with patch("bleak.BleakScanner.discover", new=AsyncMock(return_value=[])):
        scan = client.post("/api/ble/scan").json()
    assert any(d["id"] == "mock-pi0" and d["is_mock"] is True for d in scan["devices"])

    conn = client.post("/api/ble/connect", json={"device_id": "mock-pi0"}).json()
    assert conn["connected"] is True
    assert conn["mode"] == "mock"
    assert conn["pin_check"]["compatible"] is True

    # Must block without human confirmation
    denied = client.post(
        "/api/ble/run",
        json={
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "user_confirmed": False,
        },
    )
    assert denied.status_code == 403

    # Succeeds with human confirmation
    ran = client.post(
        "/api/ble/run",
        json={
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "user_confirmed": True,
        },
    ).json()
    assert ran["ok"] is True

    # Mirror, save_action, chat, stop, disconnect
    mir = client.post("/api/ble/mirror", json={"moves_deg": {"20": 15.0}}).json()
    assert mir["ok"] is True

    saved = client.post(
        "/api/ble/save-action",
        json={
            "action_name": "spider_walk",
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "overwrite": True,
            "user_confirmed": True,
        },
    ).json()
    assert saved["ok"] is True

    chat = client.post("/api/ble/chat", json={"text": "Walk forward"}).json()
    assert chat["ok"] is True
    assert "stock NinjaRobotPi0" in chat["stock_pi0_note"]

    stopped = client.post("/api/ble/stop").json()
    assert stopped["ok"] is True

    disc = client.post("/api/ble/disconnect").json()
    assert disc["connected"] is False
