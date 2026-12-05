"""Cross-platform bleak BLE manager with built-in Mock Device Offline Rehearsal."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import math
import uuid
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Any, Literal

from ninja_motion_lab.ble.chunker import (
    CHAR_COMMAND_UUID,
    CHAR_RESPONSE_UUID,
    CHAR_STATUS_UUID,
    SERVICE_UUID,
    OutboundNotifyReassembler,
    encode_ble_command,
)
from ninja_motion_lab.ble.sync_runner import (
    PinCompatibilityReport,
    check_pi0_gpio_compatibility,
    run_lockstep_simulation,
    send_agent_chat,
    send_live_pose_mirror,
    teach_ninja_agent_action,
    verify_pi0_360_calibration_compatibility,
)
from ninja_motion_lab.schemas.assembly import (
    ALLOWED_SERVO_GPIOS,
    RobotAssembly,
    ServoCalibration360,
)

logger = logging.getLogger(__name__)

MOCK_DEVICE_ID = "mock-pi0"
MOCK_DEVICE_NAME = "Mock device · Offline rehearsal"
STOCK_PI0_CHAT_NOTE = (
    "Connected to stock NinjaRobotPi0: NinjaAgent replies over Bluetooth, while physical "
    "movement execution uses Lockstep Run, Live Pose Mirror, or Save to NinjaAgent."
)


@dataclass(frozen=True)
class BleDeviceEntry:
    """Single discoverable BLE or mock device entry."""

    id: str
    name: str
    is_mock: bool = False
    rssi: int | None = None

    def to_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "name": self.name,
            "is_mock": self.is_mock,
            "rssi": self.rssi,
        }


def _default_mock_robot_info() -> dict[str, object]:
    return {
        "type": "robot_info",
        "robot_name": "NinjaRobot-Mock",
        "robot_type": "spider",
        "firmware_version": "mock-1.0.0",
        "hardware_configuration": {
            "servos": {
                "gpio_pins": [20, 21, 22, 23, 24, 25, 26, 27],
                "calibration": {"speed_percent": 80, "center_pulse": 1500},
            },
            "buzzer": {"pin": 18},
            "display": {"dc": 14, "rst": 15, "blk": 12},
        },
        "saved_actions": ["home", "wave"],
    }


class BleManager:
    """Manages BLE scanning, connection, Mock Rehearsal, Lockstep Sync, and NinjaAgent."""

    def __init__(self) -> None:
        self.mode: Literal["mock", "ble"] = "mock"
        self.connected: bool = False
        self.device_id: str | None = None
        self.device_name: str | None = None
        self.robot_info: dict[str, object] | None = None
        self.pin_check = PinCompatibilityReport(compatible=True, missing_pins=[], collisions=[])
        self.execution_status: str = "idle"
        self.logs: list[str] = ["Ready · Select Mock device or scan for Bluetooth LE Pi0"]
        self.saved_mock_actions: dict[str, str] = {}

        self._client: Any = None
        self._reassembler = OutboundNotifyReassembler()
        self._transfer_counter = 1
        self._started_events: dict[str, asyncio.Event] = {}
        self._chat_futures: dict[str, asyncio.Future[str]] = {}
        self._save_futures: dict[str, asyncio.Future[dict[str, object]]] = {}
        self._info_future: asyncio.Future[dict[str, object]] | None = None
        self._discovered_names: dict[str, str] = {MOCK_DEVICE_ID: MOCK_DEVICE_NAME}
        self._loop: asyncio.AbstractEventLoop | None = None
        self._on_link_lost: Callable[[], None] | None = None

    def set_link_lost_callback(self, callback: Callable[[], None] | None) -> None:
        """Register a hook invoked when an active BLE link drops unexpectedly (C20)."""
        self._on_link_lost = callback

    def _log(self, msg: str) -> None:
        self.logs.append(msg)
        if len(self.logs) > 80:
            self.logs = self.logs[-80:]

    def _handle_link_lost(self) -> None:
        """Transition BLE state cleanly on unexpected link drop and cancel pending waiters."""
        if not self.connected and self._client is None:
            return
        was_active = self.execution_status in ("started", "running")
        self.connected = False
        self._client = None
        self.pin_check = PinCompatibilityReport(compatible=False, missing_pins=[], collisions=[])
        self.execution_status = "unknown_link_lost" if was_active else "disconnected"

        err = ConnectionError("BLE link lost")
        if self._info_future is not None and not self._info_future.done():
            self._info_future.set_exception(err)
        for chat_fut in list(self._chat_futures.values()):
            if not chat_fut.done():
                chat_fut.set_exception(err)
        self._chat_futures.clear()
        for save_fut in list(self._save_futures.values()):
            if not save_fut.done():
                save_fut.set_exception(err)
        self._save_futures.clear()
        for ev in list(self._started_events.values()):
            ev.set()

        self._log("BLE link lost — robot execution state unknown; inspect hardware before retry")
        if self._on_link_lost is not None:
            with contextlib.suppress(Exception):
                self._on_link_lost()

    def _on_bleak_disconnect(self, _client: Any) -> None:
        """Bleak disconnected_callback marshalled onto the owning event loop."""
        loop = self._loop
        if loop is not None and not loop.is_closed():
            with contextlib.suppress(RuntimeError):
                loop.call_soon_threadsafe(self._handle_link_lost)
                return
        self._handle_link_lost()

    def _check_client_connected(self) -> bool:
        """Verify live BLE transport state; transition to link-lost if client disconnected."""
        if (
            self.mode == "ble"
            and self.connected
            and self._client is not None
            and not bool(getattr(self._client, "is_connected", True))
        ):
            self._handle_link_lost()
            return False
        return self.connected

    def status_dict(self) -> dict[str, object]:
        self._check_client_connected()
        return {
            "mode": self.mode,
            "connected": self.connected,
            "device_id": self.device_id,
            "device_name": self.device_name,
            "robot_info": self.robot_info,
            "pin_check": {
                "compatible": self.pin_check.compatible,
                "missing_pins": list(self.pin_check.missing_pins),
                "collisions": list(self.pin_check.collisions),
            },
            "execution_status": self.execution_status,
            "logs": list(self.logs),
        }

    async def scan(self, timeout_s: float = 3.0) -> list[dict[str, object]]:
        """Scan for nearby NinjaRobotPi0 BLE peripherals; always include mock-pi0."""
        results: list[BleDeviceEntry] = [
            BleDeviceEntry(id=MOCK_DEVICE_ID, name=MOCK_DEVICE_NAME, is_mock=True, rssi=None)
        ]
        try:
            from bleak import BleakScanner

            found = await BleakScanner.discover(timeout=timeout_s, service_uuids=[SERVICE_UUID])
            for dev in found:
                dev_id = str(getattr(dev, "address", ""))
                dev_name = str(getattr(dev, "name", None) or "NinjaRobot")
                if dev_id:
                    self._discovered_names[dev_id] = dev_name
                    results.append(
                        BleDeviceEntry(
                            id=dev_id,
                            name=dev_name,
                            is_mock=False,
                            rssi=getattr(dev, "rssi", None),
                        )
                    )
            self._log(f"BLE scan completed · {len(results) - 1} hardware device(s) found")
        except Exception as exc:
            self._log(f"BLE adapter unavailable ({exc}); Mock device offline rehearsal ready")
        return [item.to_dict() for item in results]

    def evaluate_pins(self, required_pins: set[int]) -> PinCompatibilityReport:
        if self.robot_info is None:
            self.pin_check = PinCompatibilityReport(
                compatible=False,
                missing_pins=sorted(required_pins),
                collisions=[],
            )
        else:
            self.pin_check = check_pi0_gpio_compatibility(self.robot_info, required_pins)
        return self.pin_check

    async def connect(
        self,
        device_id: str,
        required_pins: set[int] | None = None,
    ) -> dict[str, object]:
        """Connect to mock-pi0 or a real bleak GATT NinjaRobotPi0 device."""
        await self.disconnect()
        req_pins = required_pins or {20, 21, 22, 23, 24, 25, 26, 27}

        if device_id == MOCK_DEVICE_ID:
            self.mode = "mock"
            self.connected = True
            self.device_id = MOCK_DEVICE_ID
            self.device_name = MOCK_DEVICE_NAME
            self.robot_info = _default_mock_robot_info()
            self.evaluate_pins(req_pins)
            self.execution_status = "ready"
            self._log("Connected to Mock device · Offline rehearsal (GPIO 20-27 verified)")
            return self.status_dict()

        try:
            from bleak import BleakClient

            self._loop = asyncio.get_running_loop()
            client = BleakClient(device_id, disconnected_callback=self._on_bleak_disconnect)
            await client.connect()
            await client.start_notify(CHAR_RESPONSE_UUID, self._on_notify)
            await client.start_notify(CHAR_STATUS_UUID, self._on_notify)

            self._client = client
            self.mode = "ble"
            self.connected = True
            self.device_id = device_id
            self.device_name = self._discovered_names.get(device_id, "NinjaRobot")

            loop = self._loop
            self._info_future = loop.create_future()
            await self.send_command({"type": "robot_info"})
            try:
                self.robot_info = await asyncio.wait_for(self._info_future, timeout=5.0)
            except TimeoutError:
                self.robot_info = None
                self._log("Connected via BLE, but robot_info timed out")
            finally:
                self._info_future = None

            self.evaluate_pins(req_pins)
            self.execution_status = "ready"
            self._log(
                f"Connected to {self.device_name} ({device_id}) · "
                f"Pin check: {'OK' if self.pin_check.compatible else 'MISMATCH'}"
            )
            return self.status_dict()
        except Exception as exc:
            self._client = None
            self.connected = False
            self.execution_status = "error"
            self._log(f"BLE connection failed: {exc}")
            raise RuntimeError(f"BLE connection failed: {exc}") from exc

    async def disconnect(self) -> dict[str, object]:
        if self._client is not None:
            with contextlib.suppress(Exception):
                await self._client.disconnect()
            self._client = None
        was_connected = self.connected
        self.connected = False
        self.device_id = None
        self.device_name = None
        self.robot_info = None
        self.execution_status = "idle"
        if was_connected:
            self._log("Disconnected")
        return self.status_dict()

    def _on_notify(self, _sender: Any, data: bytearray) -> None:
        try:
            assembled = self._reassembler.feed(bytes(data))
            if assembled is None:
                return
            event = json.loads(assembled.decode("utf-8"))
        except Exception as exc:
            self._log(f"BLE notify parse error: {exc}")
            return

        if not isinstance(event, dict):
            return
        ev_type = event.get("type")
        req_id = str(event.get("request_id", ""))

        if ev_type == "robot_info" and self._info_future and not self._info_future.done():
            self._info_future.set_result(event)
        elif ev_type == "execution_status":
            status = str(event.get("status", ""))
            terminal_states = ("stopped", "error", "unknown_link_lost")
            if status and not (
                self.execution_status in terminal_states and status in ("started", "running")
            ):
                self.execution_status = status
            self._log(f"Pi0 execution_status: {status}")
            if status == "started" and req_id in self._started_events:
                self._started_events[req_id].set()
        elif ev_type == "chat_response":
            reply = str(event.get("response", event.get("text", "")))
            if req_id in self._chat_futures and not self._chat_futures[req_id].done():
                self._chat_futures[req_id].set_result(reply)
        elif ev_type == "action_save_status":
            self._log(f"Pi0 save_action: {event.get('status', 'ok')}")
            target_fut = self._save_futures.get(req_id)
            if target_fut is None and not req_id and len(self._save_futures) == 1:
                target_fut = next(iter(self._save_futures.values()))
            if target_fut is not None and not target_fut.done():
                target_fut.set_result(event)

    async def send_command(self, payload: dict[str, object]) -> None:
        """Send a JSON command over mock or bleak with IEEE CRC32 chunking when >500B."""
        if not self._check_client_connected():
            raise RuntimeError("No BLE or Mock device is connected.")
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        tid = self._transfer_counter
        self._transfer_counter += 1
        packets = encode_ble_command(raw, tid)

        if self.mode == "mock":
            self._log(f"[Mock TX] {payload.get('type')} ({len(raw)}B, {len(packets)} pkt)")
            return

        if self._client is None or not bool(getattr(self._client, "is_connected", True)):
            self._handle_link_lost()
            raise RuntimeError("BLE client handle is closed.")
        for pkt in packets:
            await self._client.write_gatt_char(CHAR_COMMAND_UUID, pkt, response=True)

    def _prepare_started_waiter(self, req_id: str) -> None:
        if self.mode == "ble":
            self._started_events[req_id] = asyncio.Event()

    def _cleanup_started_waiter(self, req_id: str) -> None:
        self._started_events.pop(req_id, None)

    async def _wait_for_started(self, req_id: str, timeout_s: float) -> bool:
        if self.mode == "mock":
            self.execution_status = "started"
            self._log(f"[Mock RX] execution_status: started ({req_id})")
            return True
        ev = self._started_events.get(req_id)
        if ev is None:
            ev = asyncio.Event()
            self._started_events[req_id] = ev
        try:
            await asyncio.wait_for(ev.wait(), timeout=timeout_s)
            return self._check_client_connected() and self.execution_status not in (
                "stopped",
                "error",
                "unknown_link_lost",
            )
        except TimeoutError:
            return False
        finally:
            self._started_events.pop(req_id, None)

    async def run_lockstep(
        self,
        python_code: str,
        required_pins: set[int],
        start_mujoco_playback: Callable[[], Awaitable[None]],
        *,
        user_confirmed: bool,
        calibrations_360: Mapping[int, ServoCalibration360] | None = None,
    ) -> dict[str, object]:
        """Execute Lockstep Sequence Sync after explicit human confirmation."""
        if not user_confirmed:
            raise PermissionError("Physical/mock execution requires explicit user confirmation.")
        if self.execution_status == "unknown_link_lost" or not self._check_client_connected():
            raise RuntimeError("Connect a Mock or BLE Pi0 device before running.")

        pin_report = self.evaluate_pins(required_pins)
        if not pin_report.compatible:
            raise ValueError(
                f"GPIO preflight failed: missing={pin_report.missing_pins}, "
                f"collisions={pin_report.collisions}"
            )
        if calibrations_360:
            verify_pi0_360_calibration_compatibility(self.robot_info, calibrations_360)

        self.execution_status = "ready"
        req_id = await run_lockstep_simulation(
            send_cmd=self.send_command,
            wait_for_started=self._wait_for_started,
            start_mujoco_playback=start_mujoco_playback,
            python_code=python_code,
            prepare_waiter=self._prepare_started_waiter,
            cleanup_waiter=self._cleanup_started_waiter,
        )
        if self.execution_status not in ("stopped", "error", "unknown_link_lost", "completed"):
            self.execution_status = "running"
        self._log(f"Lockstep sync active ({req_id})")
        return {**self.status_dict(), "ok": True, "request_id": req_id}

    async def mirror_pose(
        self,
        moves_deg: Mapping[int, float],
        *,
        assembly: RobotAssembly | None = None,
    ) -> dict[str, object]:
        if not self._check_client_connected():
            raise RuntimeError("Connect a Mock or BLE Pi0 device before pose mirroring.")
        if not moves_deg:
            raise ValueError("Live pose mirror requires at least one GPIO pin target.")

        validated: dict[int, float] = {}
        servo_by_pin = {s.gpio_pin: s for s in assembly.servos} if assembly is not None else None

        for pin_raw, deg_raw in moves_deg.items():
            pin = int(pin_raw)
            deg = float(deg_raw)
            if pin not in ALLOWED_SERVO_GPIOS:
                raise ValueError(f"GPIO {pin} is outside allowed NinjaRobotPi0 servo bank 20..27.")
            if not math.isfinite(deg) or not (-90.0 <= deg <= 90.0):
                raise ValueError(f"GPIO {pin} angle {deg} must be finite and within [-90, 90] deg.")
            if servo_by_pin is not None:
                servo = servo_by_pin.get(pin)
                if servo is None:
                    raise ValueError(
                        f"GPIO {pin} is not assigned to any servo on the active assembly."
                    )
                if servo.servo_model != "mg90s_180":
                    raise ValueError(
                        f"GPIO {pin} ('{servo.joint_name}') is a 360° continuous servo and "
                        "cannot be driven via positional Live Pose Mirror."
                    )
                if servo.cal_180 is not None and not (
                    servo.cal_180.angle_min_deg <= deg <= servo.cal_180.angle_max_deg
                ):
                    raise ValueError(
                        f"GPIO {pin} angle {deg}° is outside calibrated bounds "
                        f"[{servo.cal_180.angle_min_deg}, {servo.cal_180.angle_max_deg}] deg."
                    )
            validated[pin] = deg

        pin_report = self.evaluate_pins(set(validated.keys()))
        if not pin_report.compatible:
            raise ValueError(
                f"GPIO preflight failed for live mirror: missing={pin_report.missing_pins}, "
                f"collisions={pin_report.collisions}"
            )

        await send_live_pose_mirror(self.send_command, validated)
        return {**self.status_dict(), "ok": True, "moves_deg": validated}

    async def stop(self) -> dict[str, object]:
        if self._check_client_connected():
            await self.send_command({"type": "stop"})
            self.execution_status = "stopped"
            self._log("Emergency STOP dispatched")
        return {**self.status_dict(), "ok": True}

    async def save_action(
        self,
        action_name: str,
        python_code: str,
        *,
        overwrite: bool = False,
        user_confirmed: bool = False,
        ack_timeout_s: float = 10.0,
    ) -> dict[str, object]:
        if not user_confirmed:
            raise PermissionError("save_action requires explicit user confirmation.")
        if not self._check_client_connected():
            raise RuntimeError("Connect a Mock or BLE Pi0 device before saving action.")

        req_id = f"save-{uuid.uuid4().hex[:10]}"
        if self.mode == "mock":
            await teach_ninja_agent_action(
                self.send_command,
                action_name=action_name,
                python_code=python_code,
                overwrite=overwrite,
                request_id=req_id,
            )
            self.saved_mock_actions[action_name] = python_code
            self._log(f"[Mock RX] action_save_status: saved '{action_name}' into ActionLibrary")
            return {
                **self.status_dict(),
                "ok": True,
                "acknowledged": True,
                "request_id": req_id,
                "action_name": action_name,
            }

        loop = asyncio.get_running_loop()
        fut: asyncio.Future[dict[str, object]] = loop.create_future()
        self._save_futures[req_id] = fut
        try:
            await teach_ninja_agent_action(
                self.send_command,
                action_name=action_name,
                python_code=python_code,
                overwrite=overwrite,
                request_id=req_id,
            )
            ack = await asyncio.wait_for(fut, timeout=ack_timeout_s)
        except TimeoutError as exc:
            raise TimeoutError(
                f"Timed out waiting for Pi0 action_save_status ACK for '{action_name}'."
            ) from exc
        finally:
            self._save_futures.pop(req_id, None)

        status_str = str(ack.get("status", "")).lower()
        accepted = ack.get("ok") is True or status_str in (
            "ok",
            "saved",
            "success",
            "created",
            "overwritten",
        )
        if not accepted:
            detail = str(ack.get("error") or ack.get("message") or status_str or "rejected")
            raise RuntimeError(f"Pi0 rejected save_action '{action_name}': {detail}")

        return {
            **self.status_dict(),
            "ok": True,
            "acknowledged": True,
            "request_id": req_id,
            "action_name": action_name,
            "ack": ack,
        }

    async def chat(self, text: str) -> dict[str, object]:
        if not self._check_client_connected():
            raise RuntimeError("Connect a Mock or BLE Pi0 device before chatting with NinjaAgent.")
        req_id = f"chat-{uuid.uuid4().hex[:10]}"
        if self.mode == "mock":
            await send_agent_chat(self.send_command, text, request_id=req_id)
            reply = (
                f"[Mock NinjaAgent] Heard '{text}'. Saved actions: "
                f"{sorted(self.saved_mock_actions.keys()) or ['home', 'wave']}."
            )
            self._log(f"[Mock RX] chat_response: {reply}")
            return {"ok": True, "reply": reply, "stock_pi0_note": STOCK_PI0_CHAT_NOTE}

        loop = asyncio.get_running_loop()
        fut: asyncio.Future[str] = loop.create_future()
        self._chat_futures[req_id] = fut
        try:
            await send_agent_chat(self.send_command, text, request_id=req_id)
            reply = await asyncio.wait_for(fut, timeout=15.0)
        except TimeoutError:
            reply = "(No reply received from NinjaAgent within 15s.)"
        finally:
            self._chat_futures.pop(req_id, None)
        return {"ok": True, "reply": reply, "stock_pi0_note": STOCK_PI0_CHAT_NOTE}
