"""Canonical Pydantic v2 schemas for Ninja Motion Lab."""

from __future__ import annotations

from ninja_motion_lab.schemas.assembly import (
    ALLOWED_SERVO_GPIOS,
    PI0_SERVO_GPIO_TO_HEADER,
    PrimitiveNode,
    RobotAssembly,
    ServoCalibration180,
    ServoCalibration360,
    ServoModuleNode,
)
from ninja_motion_lab.schemas.movement import (
    EvidenceState,
    MovementDocument,
    MovementStep,
    VelocitySegment,
)
from ninja_motion_lab.schemas.package import PackageManifest
from ninja_motion_lab.schemas.profile import (
    BuiltinMovementSummary,
    JointDescriptor,
    ProfileSummary,
    RobotProfile,
)
from ninja_motion_lab.schemas.simulation import (
    BodyPose,
    JointTelemetry,
    SimStatusSnapshot,
    SimulationConfig,
    SimulationJob,
    SimulationResult,
)

__all__ = [
    "ALLOWED_SERVO_GPIOS",
    "PI0_SERVO_GPIO_TO_HEADER",
    "PrimitiveNode",
    "RobotAssembly",
    "ServoCalibration180",
    "ServoCalibration360",
    "ServoModuleNode",
    "EvidenceState",
    "MovementDocument",
    "MovementStep",
    "VelocitySegment",
    "PackageManifest",
    "BuiltinMovementSummary",
    "JointDescriptor",
    "ProfileSummary",
    "RobotProfile",
    "BodyPose",
    "JointTelemetry",
    "SimStatusSnapshot",
    "SimulationConfig",
    "SimulationJob",
    "SimulationResult",
]
