"""Canonical robot profile schema (nml.profile/1.0) and UI ProfileSummary."""

from __future__ import annotations

import hashlib
import json
from typing import Literal

from pydantic import BaseModel, Field

from ninja_motion_lab.schemas.assembly import RobotAssembly


class JointDescriptor(BaseModel):
    """Single servo joint summary bound to a BCM GPIO pin."""

    name: str
    label: str
    gpio_pin: int
    control_mode: Literal["position", "velocity"] = "position"


class BuiltinMovementSummary(BaseModel):
    """Compact movement list item displayed in profile pickers."""

    id: str
    label: str
    step_count: int = Field(ge=0)


class ProfileSummary(BaseModel):
    """Summary payload matching the locked REST API contract for /api/presets."""

    id: str
    name: str
    robot_type: Literal["humanoid", "spider", "tire", "custom"]
    version: str = "1.0.0"
    joint_count: int = Field(ge=0)
    confidence_label: Literal["Estimated model", "Physically measured"] = "Estimated model"
    joints: list[JointDescriptor] = Field(default_factory=list)
    builtin_movement_count: int = Field(default=0, ge=0)
    builtin_movements: list[BuiltinMovementSummary] = Field(default_factory=list)


class RobotProfile(BaseModel):
    """Full nml.profile/1.0 record linking a RobotAssembly to its profile metadata."""

    schema_version: Literal["nml.profile/1.0"] = "nml.profile/1.0"
    summary: ProfileSummary
    assembly: RobotAssembly
    speed_limits_percent: dict[int, int] = Field(default_factory=dict)

    def sha256(self) -> str:
        """Deterministic SHA-256 digest of the profile assembly and speed limits."""
        payload = json.dumps(
            {
                "id": self.summary.id,
                "version": self.summary.version,
                "assembly": self.assembly.model_dump(mode="json"),
                "speed_limits_percent": {
                    str(k): v for k, v in sorted(self.speed_limits_percent.items())
                },
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        return hashlib.sha256(payload).hexdigest()
