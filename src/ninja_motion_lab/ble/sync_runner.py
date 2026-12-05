"""High-level BLE workflows: GPIO preflight, Lockstep Sync, save_action, and NinjaAgent chat."""

from __future__ import annotations

import json
import math
import uuid
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass

from ninja_motion_lab.schemas.assembly import ALLOWED_SERVO_GPIOS, ServoCalibration360

SendPacketFn = Callable[[dict[str, object]], Awaitable[None]]


@dataclass(frozen=True)
class PinCompatibilityReport:
    """Structured result of checking required pins against Pi0 robot_info."""

    compatible: bool
    missing_pins: list[int]
    collisions: list[int]


def check_pi0_gpio_compatibility(
    robot_info_event: Mapping[str, object],
    required_servo_pins: set[int],
) -> PinCompatibilityReport:
    """Check required servo pins against configured gpio_pins and buzzer/display pins."""
    hw = robot_info_event.get("hardware_configuration")
    if not isinstance(hw, Mapping):
        return PinCompatibilityReport(
            compatible=False,
            missing_pins=sorted(required_servo_pins),
            collisions=[],
        )

    servos = hw.get("servos")
    configured_pins: set[int] = set()
    if isinstance(servos, Mapping) and isinstance(servos.get("gpio_pins"), list):
        configured_pins = {int(p) for p in servos["gpio_pins"]}

    missing = sorted(required_servo_pins - configured_pins)

    reserved: set[int] = set()
    buzzer = hw.get("buzzer")
    if isinstance(buzzer, Mapping) and isinstance(buzzer.get("pin"), int):
        reserved.add(buzzer["pin"])
    display = hw.get("display")
    if isinstance(display, Mapping):
        for field_name in ("dc", "rst", "blk"):
            val = display.get(field_name)
            if isinstance(val, int):
                reserved.add(val)

    collisions = sorted(required_servo_pins & reserved)
    return PinCompatibilityReport(
        compatible=(len(missing) == 0 and len(collisions) == 0),
        missing_pins=missing,
        collisions=collisions,
    )


def verify_pi0_gpio_compatibility(
    robot_info_event: Mapping[str, object],
    required_servo_pins: set[int],
) -> None:
    """Raise ValueError if required pins are missing or collide with buzzer/display."""
    hw = robot_info_event.get("hardware_configuration")
    if not isinstance(hw, Mapping):
        raise ValueError("robot_info missing hardware_configuration.")

    report = check_pi0_gpio_compatibility(robot_info_event, required_servo_pins)
    if report.missing_pins:
        raise ValueError(f"Physical Pi0 lacks required servo GPIO pin(s) {report.missing_pins}.")
    if report.collisions:
        raise ValueError(
            f"GPIO collision with Pi0 buzzer/display peripherals on pins {report.collisions}."
        )


def verify_pi0_360_calibration_compatibility(
    robot_info_event: Mapping[str, object] | None,
    calibrations_360: Mapping[int, ServoCalibration360],
) -> None:
    """Verify Pi0 reported center_pulse matches each 360° servo's stop_pulse_us (C25)."""
    if not calibrations_360:
        return
    if not isinstance(robot_info_event, Mapping):
        raise ValueError("robot_info is required to verify 360° calibration before live execution.")
    hw = robot_info_event.get("hardware_configuration")
    servos = hw.get("servos") if isinstance(hw, Mapping) else None
    cal_block = servos.get("calibration") if isinstance(servos, Mapping) else None
    if not isinstance(cal_block, Mapping):
        raise ValueError("robot_info missing servos.calibration block for 360° verification.")

    global_center = cal_block.get("center_pulse")
    per_pin_block = cal_block.get("pins") if isinstance(cal_block.get("pins"), Mapping) else None

    for pin, cal in sorted(calibrations_360.items()):
        device_center: object = None
        pin_key = str(pin)
        if isinstance(per_pin_block, Mapping):
            pin_entry = per_pin_block.get(pin_key)
            if isinstance(pin_entry, Mapping):
                device_center = pin_entry.get("center_pulse")
        if device_center is None and isinstance(cal_block.get(pin_key), Mapping):
            pin_entry_direct = cal_block.get(pin_key)
            if isinstance(pin_entry_direct, Mapping):
                device_center = pin_entry_direct.get("center_pulse")
        if device_center is None:
            device_center = global_center

        if not isinstance(device_center, (int, float)) or int(device_center) != cal.stop_pulse_us:
            raise ValueError(
                f"360° calibration mismatch on GPIO {pin}: Pi0 center_pulse={device_center!r} "
                f"does not match configured stop_pulse_us={cal.stop_pulse_us}."
            )


async def run_lockstep_simulation(
    send_cmd: SendPacketFn,
    wait_for_started: Callable[[str, float], Awaitable[bool]],
    start_mujoco_playback: Callable[[], Awaitable[None]],
    python_code: str,
    *,
    request_id: str | None = None,
    prepare_waiter: Callable[[str], None] | None = None,
    cleanup_waiter: Callable[[str], None] | None = None,
) -> str:
    """Upload SafeExecutor script (explain: false) and start MuJoCo playback on Pi0 'started'."""
    req_id = request_id or f"nml-sync-{uuid.uuid4().hex[:10]}"
    if prepare_waiter is not None:
        prepare_waiter(req_id)
    try:
        await send_cmd(
            {
                "type": "execute",
                "action": "run",
                "request_id": req_id,
                "code": python_code,
                "explain": False,
            }
        )
        started = await wait_for_started(req_id, 5.0)
        if not started:
            await send_cmd({"type": "stop", "request_id": f"stop-{req_id}"})
            raise TimeoutError("Timed out waiting for Pi0 execution_status: started.")
    finally:
        if cleanup_waiter is not None:
            cleanup_waiter(req_id)

    await start_mujoco_playback()
    return req_id


async def teach_ninja_agent_action(
    send_cmd: SendPacketFn,
    action_name: str,
    python_code: str,
    overwrite: bool = False,
    *,
    request_id: str | None = None,
) -> str:
    """Register a movement into Pi0 ActionLibrary so NinjaAgent learns it (save_action)."""
    req_id = request_id or f"save-{uuid.uuid4().hex[:10]}"
    await send_cmd(
        {
            "type": "save_action",
            "request_id": req_id,
            "name": action_name,
            "code": python_code,
            "overwrite": overwrite,
            "manifest": {
                "protocol_version": "blockly-v1",
                "generator_version": "ninja-motion-lab-v1",
                "workspace_format": "blockly-json",
            },
        }
    )
    return req_id


async def send_agent_chat(
    send_cmd: SendPacketFn,
    prompt: str,
    *,
    request_id: str | None = None,
) -> str:
    """Send natural language to NinjaAgent over BLE (stock Pi0 returns text only)."""
    req_id = request_id or f"chat-{uuid.uuid4().hex[:10]}"
    await send_cmd({"type": "chat", "request_id": req_id, "text": prompt})
    return req_id


async def send_live_pose_mirror(send_cmd: SendPacketFn, moves_deg: Mapping[int, float]) -> None:
    """Send a compact (<500B) single-packet execute snippet to mirror one keyframe on Pi0."""
    if not moves_deg:
        raise ValueError("Live pose mirror requires at least one GPIO pin target.")
    pin_dict: dict[int, float] = {}
    for p, a in sorted(moves_deg.items()):
        pin_int = int(p)
        ang_f = float(a)
        if pin_int not in ALLOWED_SERVO_GPIOS:
            raise ValueError(f"GPIO {pin_int} is outside allowed NinjaRobotPi0 servo bank 20..27.")
        if not math.isfinite(ang_f) or not (-90.0 <= ang_f <= 90.0):
            raise ValueError(
                f"GPIO {pin_int} target angle {ang_f} must be finite and within [-90, 90] deg."
            )
        pin_dict[pin_int] = round(ang_f, 1)

    code = f"robot.servos.move_pins({pin_dict!r}, speed_mode='F', easing='linear', force=True)"
    payload: dict[str, object] = {
        "type": "execute",
        "action": "run",
        "code": code,
        "explain": False,
    }
    raw_len = len(json.dumps(payload).encode("utf-8"))
    if raw_len > 500:
        raise ValueError(f"Live pose mirror payload exceeded 500B single-packet cap ({raw_len}B).")
    await send_cmd(payload)
