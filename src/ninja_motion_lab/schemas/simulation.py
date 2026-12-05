"""Simulation config, job, result, and live snapshot schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from ninja_motion_lab.schemas.movement import EvidenceState


class SimulationConfig(BaseModel):
    """nml.config/1.0 bounded headless physics configuration."""

    schema_version: Literal["nml.config/1.0"] = "nml.config/1.0"
    timestep_s: float = Field(default=0.002, gt=0.0001, le=0.02)
    control_interval_s: float = Field(default=0.010, gt=0.001, le=0.1)
    max_sim_time_s: float = Field(default=600.0, gt=0.1, le=600.0)
    max_wall_time_s: float = Field(default=300.0, gt=0.1, le=300.0)
    max_output_bytes: int = Field(default=100 * 1024 * 1024, gt=1024)
    fall_tilt_threshold_rad: float = Field(default=0.95, gt=0.1, le=3.14)
    fall_min_height_m: float = Field(default=0.02, ge=0.0, le=1.0)


class JointTelemetry(BaseModel):
    """Per-joint target vs observed telemetry matching api_and_ui_contract.md."""

    name: str
    label: str
    gpio: int
    control_mode: Literal["position", "velocity"] = "position"
    target_rad: float = 0.0
    observed_rad: float = 0.0
    target_vel_rad_s: float = 0.0
    observed_vel_rad_s: float = 0.0
    saturated: bool = False


class BodyPose(BaseModel):
    """Single rigid body pose (world position + wxyz quaternion)."""

    pos: list[float]
    quat: list[float]


class SimStatusSnapshot(BaseModel):
    """Live simulation snapshot returned by REST and streamed over /ws/sim."""

    type: Literal["sim_snapshot"] = "sim_snapshot"
    profile_id: str
    movement_id: str | None = None
    mode: Literal["pose_preview", "physics_run"] = "pose_preview"
    state: Literal["idle", "running", "paused", "completed", "cancelled", "error"] = "idle"
    sim_time_s: float = 0.0
    duration_s: float = 0.0
    wall_time_s: float = 0.0
    progress: float = 0.0
    base_pos_m: list[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0])
    base_quat_wxyz: list[float] = Field(default_factory=lambda: [1.0, 0.0, 0.0, 0.0])
    tilt_rad: float = 0.0
    fell_over: bool = False
    simulation_passed: bool = False
    failure_reasons: list[str] = Field(default_factory=list)
    rmse_rad: float = 0.0
    vel_rmse_rad_s: float = 0.0
    max_error_rad: float = 0.0
    saturated_actuators: list[str] = Field(default_factory=list)
    joints: list[JointTelemetry] = Field(default_factory=list)
    bodies: dict[str, BodyPose] = Field(default_factory=dict)
    evidence: EvidenceState = Field(default_factory=EvidenceState)
    logs: list[str] = Field(default_factory=list)


class SimulationJob(BaseModel):
    """nml.job/1.0 record for asynchronous or headless simulation runs."""

    schema_version: Literal["nml.job/1.0"] = "nml.job/1.0"
    job_id: str
    profile_id: str
    movement_id: str | None = None
    mode: Literal["pose_preview", "physics_run"] = "physics_run"
    status: Literal["queued", "running", "completed", "cancelled", "failed"] = "queued"
    result_id: str | None = None
    error: str | None = None


class SimulationResult(BaseModel):
    """nml.result/1.0 summary produced after a bounded Physics Run."""

    schema_version: Literal["nml.result/1.0"] = "nml.result/1.0"
    result_id: str
    profile_id: str
    movement_id: str | None = None
    mujoco_version: str
    complete: bool = True
    sim_time_s: float
    wall_time_s: float
    real_time_factor: float
    fell_over: bool
    simulation_passed: bool = False
    failure_reasons: list[str] = Field(default_factory=list)
    max_tilt_rad: float
    rmse_rad: float
    vel_rmse_rad_s: float = 0.0
    max_error_rad: float
    saturated_actuators: list[str] = Field(default_factory=list)
    final_base_pos_m: list[float]
    final_joints: list[JointTelemetry] = Field(default_factory=list)
    evidence: EvidenceState
