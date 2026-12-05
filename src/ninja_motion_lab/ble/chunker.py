"""Binary CRC32 BLE chunker/reassembler matching NinjaRobotPi0/ninja_ble/chunking.py."""

from __future__ import annotations

import binascii
import math
import struct
import time
from dataclasses import dataclass, field

SERVICE_UUID = "00000001-710e-4a5b-8d75-3e5b444bc3cf"
CHAR_COMMAND_UUID = "00000002-710e-4a5b-8d75-3e5b444bc3cf"
CHAR_RESPONSE_UUID = "00000003-710e-4a5b-8d75-3e5b444bc3cf"
CHAR_STATUS_UUID = "00000004-710e-4a5b-8d75-3e5b444bc3cf"

PACKET_HEADER = 0x01
PACKET_DATA = 0x02
PACKET_EOF = 0x03
INBOUND_CHUNK_SIZE = 500
OUTBOUND_NOTIFY_CHUNK_SIZE = 160
TRANSFER_TIMEOUT_S = 30.0


def encode_ble_command(payload: bytes, transfer_id: int) -> list[bytes]:
    """Encode JSON payload into single-packet (<=500B) or CRC32 chunked frames."""
    if len(payload) <= INBOUND_CHUNK_SIZE and payload[:1] not in {b"\x01", b"\x02", b"\x03"}:
        return [payload]

    total_chunks = max(1, math.ceil(len(payload) / INBOUND_CHUNK_SIZE))
    crc32_val = binascii.crc32(payload) & 0xFFFFFFFF
    header = struct.pack(
        "<BIHII",
        PACKET_HEADER,
        transfer_id & 0xFFFFFFFF,
        total_chunks,
        crc32_val,
        len(payload),
    )

    packets = [header]
    for seq in range(total_chunks):
        chunk = payload[seq * INBOUND_CHUNK_SIZE : (seq + 1) * INBOUND_CHUNK_SIZE]
        packets.append(struct.pack("<BIH", PACKET_DATA, transfer_id & 0xFFFFFFFF, seq) + chunk)

    packets.append(struct.pack("<BIH", PACKET_EOF, transfer_id & 0xFFFFFFFF, total_chunks))
    return packets


def encode_outbound_notify(payload: bytes, transfer_id: int) -> list[bytes]:
    """Encode a Pi0 outbound notification payload into 160-byte CRC32 chunks (for mock/tests)."""
    if len(payload) <= OUTBOUND_NOTIFY_CHUNK_SIZE and payload[:1] not in {
        b"\x01",
        b"\x02",
        b"\x03",
    }:
        return [payload]

    total_chunks = max(1, math.ceil(len(payload) / OUTBOUND_NOTIFY_CHUNK_SIZE))
    crc32_val = binascii.crc32(payload) & 0xFFFFFFFF
    header = struct.pack(
        "<BIHII",
        PACKET_HEADER,
        transfer_id & 0xFFFFFFFF,
        total_chunks,
        crc32_val,
        len(payload),
    )
    packets = [header]
    for seq in range(total_chunks):
        chunk = payload[seq * OUTBOUND_NOTIFY_CHUNK_SIZE : (seq + 1) * OUTBOUND_NOTIFY_CHUNK_SIZE]
        packets.append(struct.pack("<BIH", PACKET_DATA, transfer_id & 0xFFFFFFFF, seq) + chunk)
    packets.append(struct.pack("<BIH", PACKET_EOF, transfer_id & 0xFFFFFFFF, total_chunks))
    return packets


@dataclass
class OutboundNotifyReassembler:
    """Reassembles 160-byte outbound notifications sent from Pi0 CHAR_RESPONSE_UUID."""

    transfer_id: int = 0
    expected_chunks: int = 0
    expected_crc: int = 0
    expected_len: int = 0
    chunks: dict[int, bytes] = field(default_factory=dict)
    last_activity: float = 0.0

    def feed(self, packet: bytes) -> bytes | None:
        """Return full reassembled JSON bytes when EOF verifies CRC32, else None."""
        if not packet:
            return None
        if self.transfer_id and (time.monotonic() - self.last_activity > TRANSFER_TIMEOUT_S):
            self._reset()

        pkt_type = packet[0]
        if pkt_type not in (PACKET_HEADER, PACKET_DATA, PACKET_EOF):
            return packet

        self.last_activity = time.monotonic()
        if pkt_type == PACKET_HEADER and len(packet) >= 15:
            _, tid, total, crc, plen = struct.unpack_from("<BIHII", packet, 0)
            self._reset()
            self.transfer_id = tid
            self.expected_chunks = total
            self.expected_crc = crc
            self.expected_len = plen
            return None

        if pkt_type == PACKET_DATA and len(packet) >= 7:
            _, tid, seq = struct.unpack_from("<BIH", packet, 0)
            if tid == self.transfer_id:
                self.chunks[seq] = packet[7:]
            return None

        if pkt_type == PACKET_EOF and len(packet) >= 7:
            _, tid, _ = struct.unpack_from("<BIH", packet, 0)
            if tid != self.transfer_id or len(self.chunks) != self.expected_chunks:
                self._reset()
                raise ValueError("BLE outbound chunk count mismatch.")
            raw = b"".join(self.chunks[i] for i in range(self.expected_chunks))
            crc = binascii.crc32(raw) & 0xFFFFFFFF
            expected_crc, expected_len = self.expected_crc, self.expected_len
            self._reset()
            if len(raw) != expected_len or crc != expected_crc:
                raise ValueError("BLE outbound CRC32 or length mismatch.")
            return raw

        return None

    def _reset(self) -> None:
        self.transfer_id = 0
        self.expected_chunks = 0
        self.expected_crc = 0
        self.expected_len = 0
        self.chunks.clear()
