"""Canonical robot assembly schema (nml.assembly/1.0) with strict GPIO 20-27 validation."""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field, model_validator

# NinjaRobotPi0 dedicated servo GPIO pins mapped to 40-pin Raspberry Pi header numbers.
PI0_SERVO_GPIO_TO_HEADER: dict[int, int] = {
    20: 38,
    21: 40,
    22: 15,
    23: 16,
    24: 18,
    25: 22,
    26: 37,
    27: 13,
}
ALLOWED_SERVO_GPIOS: frozenset[int] = frozenset(PI0_SERVO_GPIO_TO_HEADER.keys())

Vec3 = tuple[float, float, float]
QuatWXYZ = tuple[float, float, float, float]
RGBA = tuple[float, float, float, float]


def _check_finite_tuple(values: tuple[float, ...], field_name: str) -> None:
    if any(not math.isfinite(v) for v in values):
        raise ValueError(f"{field_name} must contain only finite numbers.")


class PrimitiveNode(BaseModel):
    """Rigid primitive link (Box, Sphere, Capsule, or Cylinder) in SI units (metres, kg)."""

    id: str = Field(min_length=1, max_length=64)
    kind: Literal["box", "sphere", "capsule", "cylinder"]
    parent_id: str | None = None
    attach_site: str | None = None
    pos_m: Vec3 = (0.0, 0.0, 0.0)
    quat_wxyz: QuatWXYZ = (1.0, 0.0, 0.0, 0.0)
    size_m: Vec3 = (0.02, 0.02, 0.02)
    mass_kg: float = Field(default=0.020, gt=0.0005, le=10.0)
    rgba: RGBA = (0.25, 0.55, 0.85, 1.0)
    mesh_asset: str | None = None

    @model_validator(mode="after")
    def _validate_geometry(self) -> PrimitiveNode:
        _check_finite_tuple(self.pos_m, "pos_m")
        _check_finite_tuple(self.quat_wxyz, "quat_wxyz")
        _check_finite_tuple(self.size_m, "size_m")
        _check_finite_tuple(self.rgba, "rgba")

        sx, sy, sz = self.size_m
        if self.kind == "sphere":
            if sx <= 0.0:
                raise ValueError(f"Primitive '{self.id}' sphere radius must be > 0.")
        elif self.kind in ("capsule", "cylinder"):
            if sx <= 0.0 or sy <= 0.0:
                raise ValueError(
                    f"Primitive '{self.id}' {self.kind} requires radius > 0 and half_length > 0."
                )
        elif sx <= 0.0 or sy <= 0.0 or sz <= 0.0:
            raise ValueError(f"Primitive '{self.id}' box half-extents must all be > 0.")

        if any(not (0.0 <= c <= 1.0) for c in self.rgba):
            raise ValueError(f"Primitive '{self.id}' rgba channels must be within [0.0, 1.0].")
        return self


class ServoCalibration180(BaseModel):
    """Calibration parameters for MG90S 180-degree positional servo."""

    angle_min_deg: float = Field(default=-90.0, ge=-90.0, le=0.0)
    angle_center_deg: float = Field(default=0.0, ge=-45.0, le=45.0)
    angle_max_deg: float = Field(default=90.0, ge=0.0, le=90.0)
    pulse_min_us: int = Field(default=500, ge=400, le=1400)
    pulse_center_us: int = Field(default=1500, ge=1000, le=2000)
    pulse_max_us: int = Field(default=2500, ge=1600, le=2600)
    speed_percent: int = Field(default=80, ge=1, le=100)

    @model_validator(mode="after")
    def _check_monotonic(self) -> ServoCalibration180:
        if not (self.angle_min_deg <= self.angle_center_deg <= self.angle_max_deg):
            raise ValueError("180° servo angles must satisfy min <= center <= max.")
        if not (self.pulse_min_us < self.pulse_center_us < self.pulse_max_us):
            raise ValueError("180° servo pulses must satisfy pulse_min < pulse_center < pulse_max.")
        return self


class ServoCalibration360(BaseModel):
    """Calibration parameters for MG90S 360-degree continuous-rotation servo."""

    pulse_min_us: int = Field(default=500, ge=400, le=1400)
    stop_pulse_us: int = Field(default=1500, ge=1350, le=1650)
    pulse_max_us: int = Field(default=2500, ge=1600, le=2600)
    max_rad_s: float = Field(default=10.5, gt=0.5, le=20.0)
    spin_polarity: Literal[1, -1] = 1

    @model_validator(mode="after")
    def _check_pulses(self) -> ServoCalibration360:
        if not (self.pulse_min_us < self.stop_pulse_us < self.pulse_max_us):
            raise ValueError("360° servo pulses must satisfy pulse_min < stop_pulse < pulse_max.")
        return self


class ServoModuleNode(BaseModel):
    """MG90S servo sub-assembly created via the mandatory Builder Servo Modal."""

    id: str = Field(min_length=1, max_length=64)
    joint_name: str = Field(min_length=1, max_length=48, pattern=r"^[a-zA-Z_][a-zA-Z0-9_]*$")
    servo_model: Literal["mg90s_180", "mg90s_360"]
    gpio_pin: int
    mounting_sign: Literal[1, -1] = 1
    parent_id: str | None = None
    attach_site: str | None = None
    pos_m: Vec3 = (0.0, 0.0, 0.0)
    quat_wxyz: QuatWXYZ = (1.0, 0.0, 0.0, 0.0)
    cal_180: ServoCalibration180 | None = None
    cal_360: ServoCalibration360 | None = None

    @model_validator(mode="after")
    def _validate_servo_modal_fields(self) -> ServoModuleNode:
        _check_finite_tuple(self.pos_m, "pos_m")
        _check_finite_tuple(self.quat_wxyz, "quat_wxyz")
        if self.gpio_pin not in ALLOWED_SERVO_GPIOS:
            allowed = sorted(ALLOWED_SERVO_GPIOS)
            raise ValueError(
                f"GPIO {self.gpio_pin} is invalid for NinjaRobotPi0 servos. "
                f"Select an allowed BCM pin in {allowed}."
            )
        if self.servo_model == "mg90s_180":
            self.cal_180 = self.cal_180 or ServoCalibration180()
            self.cal_360 = None
        else:
            self.cal_360 = self.cal_360 or ServoCalibration360()
            self.cal_180 = None
        return self


class RobotAssembly(BaseModel):
    """Top-level nml.assembly/1.0 document."""

    schema_version: Literal["nml.assembly/1.0"] = "nml.assembly/1.0"
    name: str = Field(min_length=1, max_length=80)
    floating_base: bool = True
    primitives: list[PrimitiveNode] = Field(default_factory=list)
    servos: list[ServoModuleNode] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_unique_pins_and_names(self) -> RobotAssembly:
        seen_ids: set[str] = set()
        for prim in self.primitives:
            if prim.id in seen_ids:
                raise ValueError(f"Duplicate node id '{prim.id}'.")
            seen_ids.add(prim.id)

        seen_pins: dict[int, str] = {}
        seen_joints: set[str] = set()
        for servo in self.servos:
            if servo.id in seen_ids:
                raise ValueError(f"Duplicate node id '{servo.id}'.")
            seen_ids.add(servo.id)
            if servo.gpio_pin in seen_pins:
                raise ValueError(
                    f"Duplicate BCM GPIO {servo.gpio_pin} assigned to both "
                    f"'{seen_pins[servo.gpio_pin]}' and '{servo.joint_name}'."
                )
            if servo.joint_name in seen_joints:
                raise ValueError(f"Duplicate joint name '{servo.joint_name}'.")
            seen_pins[servo.gpio_pin] = servo.joint_name
            seen_joints.add(servo.joint_name)
        return self
