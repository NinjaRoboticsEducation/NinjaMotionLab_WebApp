"""Deterministic Pi0 movement compiler and paired .pi0.json / .pi0.py exporter."""

from __future__ import annotations

import json
import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

from ninja_motion_lab.schemas.assembly import ServoCalibration360

# Verified in NinjaRobotPi0/pi0servo/src/pi0servo/motion/calculator.py:8-15
PHYSICAL_MAX_VELOCITY_DEG_S: float = 600.0
FMS_MULTIPLIERS: dict[str, float] = {"F": 1.0, "M": 0.75, "S": 0.50}

# Verified keys in NinjaRobotPi0/pi0servo/src/pi0servo/motion/easing.py:106-114
VERIFIED_PI0_EASINGS: frozenset[str] = frozenset(
    {
        "linear",
        "ease_in",
        "ease_out",
        "ease_in_out",
        "ease_in_cubic",
        "ease_out_cubic",
        "ease_in_out_cubic",
    }
)


@dataclass(frozen=True)
class Pi0Step:
    """One positional step matching NinjaRobotPi0 builtin_movements.py schema."""

    moves: dict[int, float]
    speed: Literal["F", "M", "S"] = "M"
    per_servo_speeds: dict[int, Literal["F", "M", "S"]] | None = None


@dataclass(frozen=True)
class CompiledSegment:
    """Exact floating-point and rounded millisecond boundaries for one step."""

    step_index: int
    easing: str
    start_ms: int
    end_ms: int
    start_angles_deg: dict[int, float]
    per_pin_duration_s: dict[int, float]
    moves: dict[int, float]
    speed: Literal["F", "M", "S"]
    per_servo_speeds: dict[int, Literal["F", "M", "S"]] | None


def select_pi0_sequence_easing(step_index: int, total_steps: int) -> str:
    """Match NinjaRobotPi0 movement_controller.py:139-146 position-aware easing."""
    if total_steps <= 1:
        return "ease_in_out_cubic"
    if step_index == 0:
        return "ease_in_cubic"
    if step_index == total_steps - 1:
        return "ease_out_cubic"
    return "linear"


def eval_pi0_easing(easing_name: str, progress: float) -> float:
    """Evaluate verified pi0servo easing curve on clamped progress t in [0, 1]."""
    t = max(0.0, min(1.0, float(progress)))
    if easing_name == "linear":
        return t
    if easing_name == "ease_in":
        return t * t
    if easing_name == "ease_out":
        return 1.0 - (1.0 - t) * (1.0 - t)
    if easing_name == "ease_in_out":
        return 2.0 * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 2) / 2.0
    if easing_name == "ease_in_cubic":
        return t * t * t
    if easing_name == "ease_out_cubic":
        return 1.0 - (1.0 - t) ** 3
    # Default / ease_in_out_cubic
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def compile_pi0_schedule(
    steps: list[Pi0Step],
    initial_pose_deg: Mapping[int, float],
    speed_limits_percent: Mapping[int, int],
) -> list[CompiledSegment]:
    """Compute drift-free cumulative timestamps using exact Pi0 600 deg/s timing."""
    if not steps:
        raise ValueError("Movement must contain at least one step.")

    current_angles: dict[int, float] = {
        int(pin): float(ang) for pin, ang in initial_pose_deg.items()
    }
    cumulative_s = 0.0
    compiled: list[CompiledSegment] = []

    for idx, step in enumerate(steps):
        if not step.moves:
            raise ValueError(f"Step {idx + 1}: moves cannot be empty.")
        per_pin_dur: dict[int, float] = {}
        start_angles: dict[int, float] = {}
        max_dur_s = 0.0

        for pin, target_deg in step.moves.items():
            if not (-90.0 <= target_deg <= 90.0) or not math.isfinite(target_deg):
                raise ValueError(
                    f"Step {idx + 1}: GPIO {pin} angle {target_deg} outside [-90, 90]."
                )
            speed_limit = int(speed_limits_percent.get(pin, 80))
            if speed_limit <= 0:
                raise ValueError(f"GPIO {pin} speed_percent must be > 0 (got {speed_limit}).")
            mode = (step.per_servo_speeds or {}).get(pin, step.speed)
            velocity_deg_s = (
                PHYSICAL_MAX_VELOCITY_DEG_S * (speed_limit / 100.0) * FMS_MULTIPLIERS[mode]
            )
            start_deg = current_angles.get(pin, 0.0)
            start_angles[pin] = start_deg
            dur_s = abs(target_deg - start_deg) / velocity_deg_s
            per_pin_dur[pin] = dur_s
            max_dur_s = max(max_dur_s, dur_s)
            current_angles[pin] = float(target_deg)

        start_ms = int(math.floor(cumulative_s * 1000.0 + 0.5))
        cumulative_s += max_dur_s
        end_ms = int(math.floor(cumulative_s * 1000.0 + 0.5))

        easing = select_pi0_sequence_easing(idx, len(steps))
        assert easing in VERIFIED_PI0_EASINGS

        compiled.append(
            CompiledSegment(
                step_index=idx,
                easing=easing,
                start_ms=start_ms,
                end_ms=end_ms,
                start_angles_deg=start_angles,
                per_pin_duration_s=per_pin_dur,
                moves=dict(step.moves),
                speed=step.speed,
                per_servo_speeds=dict(step.per_servo_speeds) if step.per_servo_speeds else None,
            )
        )
    return compiled


def export_pi0_pair(
    movement_name: str,
    robot_type: Literal["humanoid", "spider", "tire", "custom"],
    steps: list[Pi0Step],
    initial_pose_deg: Mapping[int, float],
    speed_limits_percent: Mapping[int, int],
    *,
    has_continuous_360_channels: bool = False,
) -> tuple[str, str]:
    """Generate paired (.pi0.json, .pi0.py) artifacts from one validated schedule."""
    if has_continuous_360_channels:
        raise ValueError(
            "unsupported_control_mode: Native Pi0 .pi0.json packs only accept positional "
            "angles in [-90, 90] deg; 360-degree velocity channels cannot be exported to .pi0.json."
        )

    schedule = compile_pi0_schedule(steps, initial_pose_deg, speed_limits_percent)

    json_steps: list[dict[str, object]] = []
    for seg in schedule:
        entry: dict[str, object] = {
            "moves": {str(pin): round(ang, 3) for pin, ang in sorted(seg.moves.items())},
            "speed": seg.speed,
        }
        if seg.per_servo_speeds:
            entry["per_servo_speeds"] = {
                str(pin): spd for pin, spd in sorted(seg.per_servo_speeds.items())
            }
        json_steps.append(entry)

    pi0_json_str = json.dumps(
        {
            "movements": {movement_name: json_steps},
            "movement_robot_types": {movement_name: robot_type},
        },
        indent=2,
    )

    lines = [
        f"# Generated by Ninja Motion Lab for NinjaRobotPi0 ({movement_name})",
        "def run_movement():",
    ]
    for seg in schedule:
        lines.append("    check_stop()")
        moves_repr = repr({int(k): round(v, 3) for k, v in sorted(seg.moves.items())})
        if seg.per_servo_speeds:
            spd_repr = repr({int(k): v for k, v in sorted(seg.per_servo_speeds.items())})
            lines.append(
                f"    if not robot.servos.move_pins({moves_repr}, speed_mode={seg.speed!r}, "
                f"per_servo_speeds={spd_repr}, easing={seg.easing!r}, force=True):"
            )
        else:
            lines.append(
                f"    if not robot.servos.move_pins({moves_repr}, speed_mode={seg.speed!r}, "
                f"easing={seg.easing!r}, force=True):"
            )
        lines.append("        return")
    lines.extend(["", "run_movement()"])
    return pi0_json_str, "\n".join(lines) + "\n"


@dataclass(frozen=True)
class VelocitySegment360:
    """One calibrated 360-degree continuous-rotation segment."""

    pin_speeds_norm: dict[int, float]
    duration_s: float


def build_pi0_360_calibration_json(
    calibrations_360: Mapping[int, ServoCalibration360],
) -> str:
    """Build companion Pi0 servo.json calibration payload for 360-degree continuous servos."""
    servos_payload: dict[str, dict[str, object]] = {}
    for pin, cal in sorted(calibrations_360.items()):
        servos_payload[str(pin)] = {
            "min_pulse": cal.pulse_min_us,
            "center_pulse": cal.stop_pulse_us,
            "max_pulse": cal.pulse_max_us,
            "stop_pulse_us": cal.stop_pulse_us,
            "spin_polarity": cal.spin_polarity,
            "max_rad_s": cal.max_rad_s,
        }
    return json.dumps({"servos": servos_payload}, indent=2)


def export_pi0_360_python(
    movement_name: str,
    segments: list[VelocitySegment360],
    calibrated_360_pins: set[int],
    *,
    user_confirmed: bool = False,
    calibrations_360: Mapping[int, ServoCalibration360] | None = None,
) -> str:
    """Generate gated SafeExecutor Python for calibrated 360-degree servos (no .pi0.json)."""
    if not user_confirmed:
        raise PermissionError(
            "360-degree physical Pi0 export requires explicit user calibration confirmation."
        )
    if not segments:
        raise ValueError("360-degree movement must contain at least one segment.")

    cal_map = dict(calibrations_360 or {})
    lines = [
        f"# Generated by Ninja Motion Lab (Gated 360-deg Continuous Mode: {movement_name})",
    ]
    for pin in sorted(calibrated_360_pins):
        if pin in cal_map:
            cal = cal_map[pin]
            lines.append(
                f"# Calibration GPIO {pin}: stop_pulse_us={cal.stop_pulse_us}, "
                f"pulse_range=[{cal.pulse_min_us}, {cal.pulse_max_us}], "
                f"spin_polarity={cal.spin_polarity}, max_rad_s={cal.max_rad_s}"
            )
    lines.extend(
        [
            "def run_360_movement():",
            "    pins = robot.servos.pins",
        ]
    )
    active_pins: set[int] = set()
    lines.append("    try:")
    for idx, seg in enumerate(segments):
        if seg.duration_s <= 0 or not math.isfinite(seg.duration_s):
            raise ValueError(f"Segment {idx + 1}: duration_s must be finite and > 0.")
        pin_to_deg: dict[int, float] = {}
        for pin, norm_speed in seg.pin_speeds_norm.items():
            if pin not in calibrated_360_pins:
                raise ValueError(f"GPIO {pin} lacks verified 360-degree stop_pulse_us calibration.")
            if not (-1.0 <= norm_speed <= 1.0) or not math.isfinite(norm_speed):
                raise ValueError(f"GPIO {pin} normalized speed {norm_speed} outside [-1.0, 1.0].")
            polarity = cal_map[pin].spin_polarity if pin in cal_map else 1
            effective_norm = max(-1.0, min(1.0, norm_speed * polarity))
            pin_to_deg[pin] = round(effective_norm * 90.0, 3)
            active_pins.add(pin)

        lines.append("        check_stop()")
        lines.append(f"        cmd_{idx} = {pin_to_deg!r}")
        lines.append(f"        robot.servos.move_all_angles([cmd_{idx}.get(p) for p in pins])")
        lines.append(f"        sleep({round(seg.duration_s, 4)})")

    lines.append("    finally:")
    lines.append(f"        stop_pins = {sorted(active_pins)!r}")
    lines.append(
        "        robot.servos.move_all_angles([0.0 if p in stop_pins else None for p in pins])"
    )
    lines.extend(["", "run_360_movement()"])
    return "\n".join(lines) + "\n"
