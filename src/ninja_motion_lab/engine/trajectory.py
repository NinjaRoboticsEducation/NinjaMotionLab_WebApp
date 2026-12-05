"""100 Hz control scheduler evaluating Pi0 S/M/F segments and 360-degree velocity tracks."""

from __future__ import annotations

import math
from collections.abc import Mapping

from ninja_motion_lab.exporters.pi0_exporter import (
    CompiledSegment,
    Pi0Step,
    compile_pi0_schedule,
    eval_pi0_easing,
)
from ninja_motion_lab.schemas.assembly import RobotAssembly
from ninja_motion_lab.schemas.movement import MovementDocument


class TrajectoryScheduler:
    """Deterministic evaluator mapping sim_time_s -> per-GPIO actuator targets (rad or rad/s)."""

    def __init__(
        self,
        movement: MovementDocument,
        assembly: RobotAssembly,
        speed_limits_percent: Mapping[int, int] | None = None,
    ) -> None:
        self.movement = movement
        self._servo_mode: dict[int, str] = {s.gpio_pin: s.servo_model for s in assembly.servos}
        self._max_rad_s: dict[int, float] = {
            s.gpio_pin: (s.cal_360.max_rad_s if s.cal_360 else 10.5) for s in assembly.servos
        }
        self._spin_polarity: dict[int, int] = {
            s.gpio_pin: (s.cal_360.spin_polarity if s.cal_360 else 1) for s in assembly.servos
        }
        limits = dict(
            speed_limits_percent
            or {s.gpio_pin: (s.cal_180.speed_percent if s.cal_180 else 80) for s in assembly.servos}
        )
        self._initial_pose_deg: dict[int, float] = {
            int(k): float(v) for k, v in movement.initial_pose_deg.items()
        }
        for s in assembly.servos:
            self._initial_pose_deg.setdefault(s.gpio_pin, 0.0)

        self.segments: list[CompiledSegment] = []
        if movement.steps:
            pi0_steps = [
                Pi0Step(
                    moves={int(k): float(v) for k, v in step.moves.items()},
                    speed=step.speed,
                    per_servo_speeds={int(k): v for k, v in step.per_servo_speeds.items()} or None,
                )
                for step in movement.steps
            ]
            self.segments = compile_pi0_schedule(pi0_steps, self._initial_pose_deg, limits)

        self._pos_duration_s = (self.segments[-1].end_ms / 1000.0) if self.segments else 0.0
        self._vel_duration_s = sum(seg.duration_ms for seg in movement.velocity_segments) / 1000.0
        self.duration_s = max(self._pos_duration_s, self._vel_duration_s, 0.01)

    def initial_targets_rad(self) -> dict[int, float]:
        """Return initial joint targets in radians (0.0 for velocity servos)."""
        out: dict[int, float] = {}
        for pin, mode in self._servo_mode.items():
            if mode == "mg90s_180":
                out[pin] = math.radians(self._initial_pose_deg.get(pin, 0.0))
            else:
                out[pin] = 0.0
        return out

    def sample_ctrl(self, sim_time_s: float) -> dict[int, float]:
        """Sample actuator control targets (rad for 180°, rad/s for 360°) at sim_time_s."""
        targets = self.initial_targets_rad()
        t_s = max(0.0, float(sim_time_s))

        # 1. Positional 180° segments
        if self.segments:
            t_ms = t_s * 1000.0
            active_seg: CompiledSegment | None = None
            for seg in self.segments:
                if t_ms <= seg.end_ms:
                    active_seg = seg
                    break
                for pin, deg in seg.moves.items():
                    if self._servo_mode.get(pin) == "mg90s_180":
                        targets[pin] = math.radians(deg)
            if active_seg is not None:
                seg_elapsed_s = max(0.0, t_s - (active_seg.start_ms / 1000.0))
                for pin, target_deg in active_seg.moves.items():
                    if self._servo_mode.get(pin) != "mg90s_180":
                        continue
                    start_deg = active_seg.start_angles_deg.get(
                        pin, self._initial_pose_deg.get(pin, 0.0)
                    )
                    pin_dur_s = active_seg.per_pin_duration_s.get(pin, 0.0)
                    if pin_dur_s <= 1e-9:
                        deg_now = target_deg
                    else:
                        progress = min(1.0, seg_elapsed_s / pin_dur_s)
                        eased = eval_pi0_easing(active_seg.easing, progress)
                        deg_now = start_deg + (target_deg - start_deg) * eased
                    targets[pin] = math.radians(deg_now)

        # 2. Continuous 360° velocity segments
        if self.movement.velocity_segments:
            cursor_s = 0.0
            for vseg in self.movement.velocity_segments:
                seg_dur_s = vseg.duration_ms / 1000.0
                if cursor_s <= t_s < cursor_s + seg_dur_s:
                    for pin_str, norm_speed in vseg.pin_speeds_norm.items():
                        pin = int(pin_str)
                        if self._servo_mode.get(pin) == "mg90s_360":
                            max_v = self._max_rad_s.get(pin, 10.5)
                            pol = self._spin_polarity.get(pin, 1)
                            targets[pin] = float(norm_speed) * max_v * pol
                    break
                cursor_s += seg_dur_s

        return targets
