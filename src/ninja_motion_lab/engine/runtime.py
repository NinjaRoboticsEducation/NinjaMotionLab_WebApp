"""Headless MuJoCo simulation runner separating Pose Preview from Physics Run."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

import mujoco
import numpy as np
import numpy.typing as npt

from ninja_motion_lab.engine.checkpoints import CheckpointStore, SimulationCheckpoint
from ninja_motion_lab.schemas.simulation import BodyPose, JointTelemetry


@dataclass(frozen=True)
class PoseFrame:
    """Compact pose snapshot streamed over WebSocket at 30-60 Hz (always copied from MjData)."""

    sim_time_s: float
    xpos: npt.NDArray[np.float32]
    xquat: npt.NDArray[np.float32]
    qpos: npt.NDArray[np.float32]
    saturated_actuators: tuple[str, ...]
    base_pos_m: tuple[float, float, float]
    base_quat_wxyz: tuple[float, float, float, float]
    tilt_rad: float
    fell_over: bool
    bodies: dict[str, BodyPose]
    joints: tuple[JointTelemetry, ...]
    rmse_rad: float
    max_error_rad: float
    vel_rmse_rad_s: float = 0.0


def evaluate_simulation_pass(
    *,
    complete: bool,
    fell_over: bool,
    max_tilt_rad: float,
    fall_tilt_threshold_rad: float,
    rmse_rad: float,
    vel_rmse_rad_s: float,
    max_error_rad: float,
) -> tuple[bool, list[str]]:
    """Evaluate explicit pass criteria for a completed Physics Run (D01)."""
    reasons: list[str] = []
    if not complete:
        reasons.append("Simulation did not complete full duration")
    if fell_over or max_tilt_rad > fall_tilt_threshold_rad:
        reasons.append("Robot exceeded tilt threshold or fell over")
    if not all(math.isfinite(v) for v in (max_tilt_rad, rmse_rad, vel_rmse_rad_s, max_error_rad)):
        reasons.append("Non-finite simulation telemetry detected")
    return (len(reasons) == 0, reasons)


def _tilt_from_quat_wxyz(quat: tuple[float, float, float, float]) -> float:
    """Compute angle (radians) between body +Z axis and world +Z axis."""
    w, x, y, z = quat
    # Third column z-component of rotation matrix: 1 - 2*(x^2 + y^2)
    cos_tilt = max(-1.0, min(1.0, 1.0 - 2.0 * (x * x + y * y)))
    return float(math.acos(cos_tilt))


class HeadlessMuJoCoRunner:
    """Manages headless MuJoCo state for both Pose Preview and 500 Hz Physics Runs."""

    def __init__(
        self,
        model: Any,
        gpio_to_joint: Mapping[int, str],
        gpio_to_actuator: Mapping[int, str],
        part_to_body: Mapping[str, str] | None = None,
        *,
        gpio_to_control_mode: Mapping[int, str] | None = None,
        fall_tilt_threshold_rad: float = 0.95,
        fall_min_height_m: float = 0.02,
    ) -> None:
        self.model = model
        self.data = mujoco.MjData(model)
        self.checkpoints = CheckpointStore(model)
        self.step_index = 0
        self._fall_tilt_threshold_rad = fall_tilt_threshold_rad
        self._fall_min_height_m = fall_min_height_m

        self._gpio_to_joint: dict[int, str] = dict(gpio_to_joint)
        self._gpio_to_actuator: dict[int, str] = dict(gpio_to_actuator)
        self._gpio_qpos_adr: dict[int, int] = {}
        self._gpio_dof_adr: dict[int, int] = {}
        self._gpio_act_id: dict[int, int] = {}
        self._gpio_control_mode: dict[int, Literal["position", "velocity"]] = {}
        self._last_targets_rad: dict[int, float] = {}
        self._last_targets_vel_rad_s: dict[int, float] = {}

        for pin, j_name in gpio_to_joint.items():
            j_id = int(mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, j_name))
            if j_id >= 0:
                self._gpio_qpos_adr[pin] = int(model.jnt_qposadr[j_id])
                self._gpio_dof_adr[pin] = int(model.jnt_dofadr[j_id])
                self._last_targets_rad[pin] = 0.0
                self._last_targets_vel_rad_s[pin] = 0.0
                if gpio_to_control_mode and pin in gpio_to_control_mode:
                    mode_raw = gpio_to_control_mode[pin]
                    self._gpio_control_mode[pin] = (
                        "velocity" if mode_raw == "velocity" else "position"
                    )
                else:
                    is_limited = bool(model.jnt_limited[j_id])
                    self._gpio_control_mode[pin] = "position" if is_limited else "velocity"

        for pin, a_name in gpio_to_actuator.items():
            a_id = int(mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, a_name))
            if a_id >= 0:
                self._gpio_act_id[pin] = a_id

        self._part_to_body_id: dict[str, int] = {}
        if part_to_body:
            for part_id, body_name in part_to_body.items():
                b_id = int(mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, body_name))
                if b_id >= 0:
                    self._part_to_body_id[part_id] = b_id
        else:
            for b_id in range(1, int(model.nbody)):
                b_name = mujoco.mj_id2name(model, mujoco.mjtObj.mjOBJ_BODY, b_id)
                if b_name:
                    self._part_to_body_id[str(b_name)] = b_id

        self._root_body_id = int(mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, "robot_root"))
        if self._root_body_id < 0 and int(model.nbody) > 1:
            self._root_body_id = 1

        mujoco.mj_forward(self.model, self.data)
        self._initial_root_z_m = (
            float(self.data.xpos[self._root_body_id][2]) if self._root_body_id >= 0 else 0.0
        )
        self._initial_checkpoint = self.save_checkpoint()

    def reset(self) -> PoseFrame:
        """Restore initial checkpoint cleanly."""
        self.restore_checkpoint(self._initial_checkpoint)
        for pin in self._last_targets_rad:
            self._last_targets_rad[pin] = 0.0
        for pin in self._last_targets_vel_rad_s:
            self._last_targets_vel_rad_s[pin] = 0.0
        return self.snapshot_frame()

    def preview_pose(self, gpio_targets_rad: Mapping[int, float]) -> PoseFrame:
        """Pose Preview (Geometry Only): set positional joint qpos and call mj_forward."""
        for pin, target_val in gpio_targets_rad.items():
            mode = self._gpio_control_mode.get(pin, "position")
            if mode == "velocity":
                self._last_targets_vel_rad_s[pin] = 0.0
                if pin in self._gpio_act_id:
                    self.data.ctrl[self._gpio_act_id[pin]] = 0.0
                continue
            if pin in self._gpio_qpos_adr:
                self.data.qpos[self._gpio_qpos_adr[pin]] = float(target_val)
                self._last_targets_rad[pin] = float(target_val)
            if pin in self._gpio_act_id:
                self.data.ctrl[self._gpio_act_id[pin]] = float(target_val)
        mujoco.mj_forward(self.model, self.data)
        return self.snapshot_frame()

    def step_physics(
        self,
        gpio_ctrl: Mapping[int, float],
        substeps: int = 5,
    ) -> PoseFrame:
        """Physics Run: apply ctrl (rad for position, rad/s for velocity), integrate via mj_step."""
        for pin, ctrl_val in gpio_ctrl.items():
            val = float(ctrl_val)
            if pin in self._gpio_act_id:
                self.data.ctrl[self._gpio_act_id[pin]] = val
            mode = self._gpio_control_mode.get(pin, "position")
            if mode == "velocity":
                if pin in self._last_targets_vel_rad_s:
                    self._last_targets_vel_rad_s[pin] = val
            elif pin in self._last_targets_rad:
                self._last_targets_rad[pin] = val

        for _ in range(substeps):
            mujoco.mj_step(self.model, self.data)
            self.step_index += 1

        mujoco.mj_forward(self.model, self.data)
        return self.snapshot_frame()

    def snapshot_frame(self) -> PoseFrame:
        """Return an immutable float32 copy + structured telemetry safe for async boundaries."""
        saturated_names: list[str] = []
        saturated_pins: set[int] = set()
        act_id_to_pin = {aid: pin for pin, aid in self._gpio_act_id.items()}

        for idx in range(int(self.model.nu)):
            if bool(self.model.actuator_forcelimited[idx]):
                lo, hi = self.model.actuator_forcerange[idx]
                frc = float(self.data.actuator_force[idx])
                if frc <= float(lo) + 1e-4 or frc >= float(hi) - 1e-4:
                    name = mujoco.mj_id2name(self.model, mujoco.mjtObj.mjOBJ_ACTUATOR, idx)
                    if name:
                        saturated_names.append(str(name))
                    if idx in act_id_to_pin:
                        saturated_pins.add(act_id_to_pin[idx])

        xpos = self.data.xpos.astype(np.float32, copy=True)
        xquat = self.data.xquat.astype(np.float32, copy=True)
        qpos = self.data.qpos.astype(np.float32, copy=True)

        if self._root_body_id >= 0:
            bp = xpos[self._root_body_id]
            bq = xquat[self._root_body_id]
            base_pos = (float(bp[0]), float(bp[1]), float(bp[2]))
            base_quat = (float(bq[0]), float(bq[1]), float(bq[2]), float(bq[3]))
        else:
            base_pos = (0.0, 0.0, 0.0)
            base_quat = (1.0, 0.0, 0.0, 0.0)

        tilt_rad = _tilt_from_quat_wxyz(base_quat)
        low_profile_min_z = min(self._fall_min_height_m, 0.012, self._initial_root_z_m * 0.35)
        fell_over = tilt_rad > self._fall_tilt_threshold_rad or (
            self._fall_min_height_m > 0.0 and base_pos[2] < low_profile_min_z
        )

        bodies: dict[str, BodyPose] = {}
        for part_id, b_id in self._part_to_body_id.items():
            bodies[part_id] = BodyPose(
                pos=[round(float(v), 5) for v in xpos[b_id]],
                quat=[round(float(v), 5) for v in xquat[b_id]],
            )

        joints: list[JointTelemetry] = []
        pos_sq_errors: list[float] = []
        vel_sq_errors: list[float] = []
        max_err = 0.0
        for pin in sorted(self._gpio_qpos_adr):
            j_full = self._gpio_to_joint[pin]
            j_short = j_full.removesuffix("_hinge")
            mode = self._gpio_control_mode.get(pin, "position")
            obs_pos = float(self.data.qpos[self._gpio_qpos_adr[pin]])
            obs_vel = (
                float(self.data.qvel[self._gpio_dof_adr[pin]]) if pin in self._gpio_dof_adr else 0.0
            )
            if mode == "velocity":
                tgt_pos = 0.0
                tgt_vel = float(self._last_targets_vel_rad_s.get(pin, 0.0))
                vel_err = abs(tgt_vel - obs_vel)
                vel_sq_errors.append(vel_err * vel_err)
            else:
                tgt_pos = float(self._last_targets_rad.get(pin, 0.0))
                tgt_vel = 0.0
                pos_err = abs(tgt_pos - obs_pos)
                pos_sq_errors.append(pos_err * pos_err)
                max_err = max(max_err, pos_err)
            joints.append(
                JointTelemetry(
                    name=j_short,
                    label=j_short.replace("_", " ").capitalize(),
                    gpio=pin,
                    control_mode=mode,
                    target_rad=round(tgt_pos, 5),
                    observed_rad=round(obs_pos, 5),
                    target_vel_rad_s=round(tgt_vel, 5),
                    observed_vel_rad_s=round(obs_vel, 5),
                    saturated=pin in saturated_pins,
                )
            )

        rmse = math.sqrt(sum(pos_sq_errors) / len(pos_sq_errors)) if pos_sq_errors else 0.0
        vel_rmse = math.sqrt(sum(vel_sq_errors) / len(vel_sq_errors)) if vel_sq_errors else 0.0

        return PoseFrame(
            sim_time_s=float(self.data.time),
            xpos=xpos,
            xquat=xquat,
            qpos=qpos,
            saturated_actuators=tuple(saturated_names),
            base_pos_m=base_pos,
            base_quat_wxyz=base_quat,
            tilt_rad=tilt_rad,
            fell_over=fell_over,
            bodies=bodies,
            joints=tuple(joints),
            rmse_rad=rmse,
            max_error_rad=max_err,
            vel_rmse_rad_s=vel_rmse,
        )

    def save_checkpoint(self) -> SimulationCheckpoint:
        return self.checkpoints.capture(self.data, self.step_index)

    def restore_checkpoint(self, cp: SimulationCheckpoint) -> None:
        self.step_index = self.checkpoints.restore(self.data, cp)
