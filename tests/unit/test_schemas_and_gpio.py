"""Unit tests for canonical schemas and BCM GPIO 20-27 validation."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from ninja_motion_lab.schemas.assembly import (
    ALLOWED_SERVO_GPIOS,
    PI0_SERVO_GPIO_TO_HEADER,
    PrimitiveNode,
    RobotAssembly,
    ServoCalibration180,
    ServoCalibration360,
    ServoModuleNode,
)
from ninja_motion_lab.schemas.movement import EvidenceState, MovementDocument, MovementStep


def test_pi0_gpio_allowlist_matches_hardware_header() -> None:
    assert sorted(ALLOWED_SERVO_GPIOS) == [20, 21, 22, 23, 24, 25, 26, 27]
    assert PI0_SERVO_GPIO_TO_HEADER[20] == 38
    assert PI0_SERVO_GPIO_TO_HEADER[27] == 13


def test_rejects_out_of_range_gpio() -> None:
    with pytest.raises(ValidationError, match="GPIO 18 is invalid"):
        ServoModuleNode(
            id="s1",
            joint_name="bad_servo",
            servo_model="mg90s_180",
            gpio_pin=18,
        )


def test_rejects_duplicate_gpio_in_assembly() -> None:
    with pytest.raises(ValidationError, match="Duplicate BCM GPIO 20"):
        RobotAssembly(
            name="DupBot",
            servos=[
                ServoModuleNode(id="s1", joint_name="j1", servo_model="mg90s_180", gpio_pin=20),
                ServoModuleNode(id="s2", joint_name="j2", servo_model="mg90s_180", gpio_pin=20),
            ],
        )


def test_calibration_bounds_validation() -> None:
    with pytest.raises(ValidationError, match="pulse_min < pulse_center < pulse_max"):
        ServoCalibration180(pulse_min_us=1400, pulse_center_us=1200, pulse_max_us=2000)

    cal360 = ServoCalibration360(pulse_min_us=500, stop_pulse_us=1500, pulse_max_us=2500)
    assert cal360.max_rad_s == 10.5


def test_primitive_size_and_rgba_validation() -> None:
    with pytest.raises(ValidationError, match="box half-extents"):
        PrimitiveNode(id="b1", kind="box", size_m=(0.01, 0.0, 0.01))

    sphere = PrimitiveNode(id="sp1", kind="sphere", size_m=(0.02, 0.0, 0.0))
    assert sphere.kind == "sphere"


def test_four_tier_evidence_defaults_false() -> None:
    ev = EvidenceState()
    assert ev.contract_checked is False
    assert ev.simulation_tested is False
    assert ev.physically_validated is False
    assert ev.deployed is False

    doc = MovementDocument(
        id="test_move",
        label="Test Move",
        profile_id="pi0_spider",
        steps=[MovementStep(moves={"20": 30.0}, speed="M")],
    )
    assert doc.steps[0].moves["20"] == 30.0
