"""bleak cross-platform BLE GATT client, CRC32 chunker, and Lockstep/Agent runner."""

from __future__ import annotations

from ninja_motion_lab.ble.chunker import (
    CHAR_COMMAND_UUID,
    CHAR_RESPONSE_UUID,
    CHAR_STATUS_UUID,
    INBOUND_CHUNK_SIZE,
    OUTBOUND_NOTIFY_CHUNK_SIZE,
    PACKET_DATA,
    PACKET_EOF,
    PACKET_HEADER,
    SERVICE_UUID,
    TRANSFER_TIMEOUT_S,
    OutboundNotifyReassembler,
    encode_ble_command,
)
from ninja_motion_lab.ble.client import (
    MOCK_DEVICE_ID,
    MOCK_DEVICE_NAME,
    STOCK_PI0_CHAT_NOTE,
    BleDeviceEntry,
    BleManager,
)
from ninja_motion_lab.ble.sync_runner import (
    PinCompatibilityReport,
    check_pi0_gpio_compatibility,
    run_lockstep_simulation,
    send_agent_chat,
    send_live_pose_mirror,
    teach_ninja_agent_action,
    verify_pi0_gpio_compatibility,
)

__all__ = [
    "SERVICE_UUID",
    "CHAR_COMMAND_UUID",
    "CHAR_RESPONSE_UUID",
    "CHAR_STATUS_UUID",
    "PACKET_HEADER",
    "PACKET_DATA",
    "PACKET_EOF",
    "INBOUND_CHUNK_SIZE",
    "OUTBOUND_NOTIFY_CHUNK_SIZE",
    "TRANSFER_TIMEOUT_S",
    "OutboundNotifyReassembler",
    "encode_ble_command",
    "MOCK_DEVICE_ID",
    "MOCK_DEVICE_NAME",
    "STOCK_PI0_CHAT_NOTE",
    "BleDeviceEntry",
    "BleManager",
    "PinCompatibilityReport",
    "check_pi0_gpio_compatibility",
    "verify_pi0_gpio_compatibility",
    "run_lockstep_simulation",
    "teach_ninja_agent_action",
    "send_agent_chat",
    "send_live_pose_mirror",
]
