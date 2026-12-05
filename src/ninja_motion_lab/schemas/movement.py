"""Canonical movement schema (nml.movement/1.0) and Four-Tier Evidence state."""

from __future__ import annotations

import hashlib
import json
import math
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from ninja_motion_lab.schemas.assembly import ALLOWED_SERVO_GPIOS, RobotAssembly

SpeedMode = Literal["S", "M", "F"]


class EvidenceState(BaseModel):
    """Four-Tier Artifact Evidence Model (never collapsed into one 'Safe' badge)."""

    contract_checked: bool = False
    simulation_tested: bool = False
    simulation_passed: bool = False
    physically_validated: bool = False
    deployed: bool = False
    assembly_sha256: str = ""
    movement_sha256: str = ""


def compute_assembly_sha256(assembly: RobotAssembly) -> str:
    """Deterministic SHA-256 digest of a RobotAssembly."""
    payload = json.dumps(
        assembly.model_dump(mode="json"),
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def compute_movement_sha256(movement: MovementDocument) -> str:
    """Deterministic SHA-256 digest of a MovementDocument excluding mutable evidence."""
    data = movement.model_dump(mode="json", exclude={"evidence"})
    payload = json.dumps(data, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def validate_movement_against_assembly(
    movement: MovementDocument,
    assembly: RobotAssembly,
) -> None:
    """Validate movement pins, servo control modes, and calibration bounds against an assembly."""
    servo_by_pin = {s.gpio_pin: s for s in assembly.servos}

    for pin_str, deg in movement.initial_pose_deg.items():
        pin = int(pin_str)
        servo = servo_by_pin.get(pin)
        if servo is None:
            raise ValueError(
                f"initial_pose_deg references GPIO {pin}, which is not assigned on "
                f"assembly '{assembly.name}'."
            )
        if servo.servo_model != "mg90s_180":
            raise ValueError(
                f"initial_pose_deg GPIO {pin} targets continuous 360° servo '{servo.joint_name}'; "
                "positional angles are only valid for mg90s_180 servos."
            )
        if servo.cal_180 is not None and not (
            servo.cal_180.angle_min_deg <= deg <= servo.cal_180.angle_max_deg
        ):
            raise ValueError(
                f"initial_pose_deg GPIO {pin} angle {deg}° is outside calibrated range "
                f"[{servo.cal_180.angle_min_deg}, {servo.cal_180.angle_max_deg}] deg."
            )

    for step_idx, step in enumerate(movement.steps, start=1):
        for pin_str, deg in step.moves.items():
            pin = int(pin_str)
            servo = servo_by_pin.get(pin)
            if servo is None:
                raise ValueError(
                    f"Step {step_idx} references GPIO {pin}, which is not assigned on "
                    f"assembly '{assembly.name}'."
                )
            if servo.servo_model != "mg90s_180":
                raise ValueError(
                    f"Step {step_idx} GPIO {pin} targets continuous 360° servo "
                    f"'{servo.joint_name}'; use velocity_segments for mg90s_360 servos."
                )
            if servo.cal_180 is not None and not (
                servo.cal_180.angle_min_deg <= deg <= servo.cal_180.angle_max_deg
            ):
                raise ValueError(
                    f"Step {step_idx} GPIO {pin} angle {deg}° is outside calibrated range "
                    f"[{servo.cal_180.angle_min_deg}, {servo.cal_180.angle_max_deg}] deg."
                )
        for pin_str in step.per_servo_speeds:
            pin = int(pin_str)
            servo = servo_by_pin.get(pin)
            if servo is None:
                raise ValueError(
                    f"Step {step_idx} per_servo_speeds references unassigned GPIO {pin} on "
                    f"assembly '{assembly.name}'."
                )
            if servo.servo_model != "mg90s_180":
                raise ValueError(
                    f"Step {step_idx} per_servo_speeds GPIO {pin} targets continuous 360° servo "
                    f"'{servo.joint_name}'."
                )

    for seg_idx, vseg in enumerate(movement.velocity_segments, start=1):
        for pin_str in vseg.pin_speeds_norm:
            pin = int(pin_str)
            servo = servo_by_pin.get(pin)
            if servo is None:
                raise ValueError(
                    f"Velocity segment {seg_idx} references GPIO {pin}, which is not assigned on "
                    f"assembly '{assembly.name}'."
                )
            if servo.servo_model != "mg90s_360":
                raise ValueError(
                    f"Velocity segment {seg_idx} GPIO {pin} targets positional 180° servo "
                    f"'{servo.joint_name}'; use positional steps for mg90s_180 servos."
                )


class MovementStep(BaseModel):
    """One positional keyframe step targeting BCM GPIO pins in [-90, 90] deg."""

    moves: dict[str, float] = Field(default_factory=dict)
    speed: SpeedMode = "M"
    per_servo_speeds: dict[str, SpeedMode] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _validate_moves(self) -> MovementStep:
        if not self.moves:
            raise ValueError("MovementStep.moves cannot be empty.")
        normalized_moves: dict[str, float] = {}
        for pin_key, deg in self.moves.items():
            try:
                pin_int = int(pin_key)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Invalid GPIO pin key: {pin_key!r}") from exc
            if pin_int not in ALLOWED_SERVO_GPIOS:
                raise ValueError(
                    f"GPIO {pin_int} is outside allowed NinjaRobotPi0 servo bank 20..27."
                )
            if not math.isfinite(deg) or not (-90.0 <= deg <= 90.0):
                raise ValueError(f"GPIO {pin_int} target angle {deg} must be within [-90, 90] deg.")
            normalized_moves[str(pin_int)] = float(deg)
        self.moves = normalized_moves

        normalized_speeds: dict[str, SpeedMode] = {}
        for pin_key, spd in self.per_servo_speeds.items():
            pin_int = int(pin_key)
            if pin_int not in ALLOWED_SERVO_GPIOS:
                raise ValueError(f"per_servo_speeds GPIO {pin_int} outside 20..27.")
            normalized_speeds[str(pin_int)] = spd
        self.per_servo_speeds = normalized_speeds
        return self


class VelocitySegment(BaseModel):
    """One 360-degree continuous-rotation velocity segment."""

    pin_speeds_norm: dict[str, float] = Field(default_factory=dict)
    duration_ms: int = Field(gt=0, le=600_000)

    @model_validator(mode="after")
    def _validate_velocity_segment(self) -> VelocitySegment:
        if not self.pin_speeds_norm:
            raise ValueError("VelocitySegment.pin_speeds_norm cannot be empty.")
        normalized: dict[str, float] = {}
        for pin_key, speed in self.pin_speeds_norm.items():
            pin_int = int(pin_key)
            if pin_int not in ALLOWED_SERVO_GPIOS:
                raise ValueError(f"VelocitySegment GPIO {pin_int} outside 20..27.")
            if not math.isfinite(speed) or not (-1.0 <= speed <= 1.0):
                raise ValueError(f"GPIO {pin_int} normalized speed {speed} outside [-1.0, 1.0].")
            normalized[str(pin_int)] = float(speed)
        self.pin_speeds_norm = normalized
        return self


class MovementDocument(BaseModel):
    """Canonical nml.movement/1.0 document shared across REST, MCP, Engine, and Exporters."""

    schema_version: Literal["nml.movement/1.0"] = "nml.movement/1.0"
    id: str = Field(min_length=1, max_length=96)
    label: str = Field(min_length=1, max_length=120)
    profile_id: str = Field(min_length=1, max_length=64)
    origin: Literal["builtin", "custom"] = "custom"
    initial_pose_deg: dict[str, float] = Field(default_factory=dict)
    steps: list[MovementStep] = Field(default_factory=list)
    velocity_segments: list[VelocitySegment] = Field(default_factory=list)
    duration_ms: int = Field(default=0, ge=0)
    evidence: EvidenceState = Field(default_factory=EvidenceState)

    @model_validator(mode="after")
    def _validate_tracks(self) -> MovementDocument:
        if not self.steps and not self.velocity_segments:
            raise ValueError("Movement must define at least one positional step or velocity track.")
        normalized_init: dict[str, float] = {}
        for pin_key, deg in self.initial_pose_deg.items():
            pin_int = int(pin_key)
            if pin_int not in ALLOWED_SERVO_GPIOS:
                raise ValueError(f"initial_pose_deg GPIO {pin_int} outside 20..27.")
            if not math.isfinite(deg) or not (-90.0 <= deg <= 90.0):
                raise ValueError(f"initial_pose_deg GPIO {pin_int} angle {deg} outside [-90, 90].")
            normalized_init[str(pin_int)] = float(deg)
        self.initial_pose_deg = normalized_init
        return self
