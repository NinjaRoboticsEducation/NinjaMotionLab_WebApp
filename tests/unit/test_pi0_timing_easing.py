"""Unit tests for Pi0 600 deg/s timing, verified pi0servo easing, and 360-degree gating."""

from __future__ import annotations

import json

import pytest

from ninja_motion_lab.exporters.pi0_exporter import (
    VERIFIED_PI0_EASINGS,
    Pi0Step,
    VelocitySegment360,
    compile_pi0_schedule,
    eval_pi0_easing,
    export_pi0_360_python,
    export_pi0_pair,
    select_pi0_sequence_easing,
)


def test_600_deg_s_timing_and_verified_easing_keys() -> None:
    steps = [
        Pi0Step(moves={20: 90.0}, speed="F"),  # 90 deg / (600 * 1.0 * 1.0) = 0.15s = 150ms
        Pi0Step(moves={20: 0.0}, speed="M"),  # 90 deg / (600 * 1.0 * 0.75) = 0.20s = 200ms
        Pi0Step(moves={20: -90.0}, speed="S"),  # 90 deg / (600 * 1.0 * 0.50) = 0.30s = 300ms
    ]
    sched = compile_pi0_schedule(steps, {20: 0.0}, {20: 100})
    assert [s.end_ms for s in sched] == [150, 350, 650]
    assert [s.easing for s in sched] == ["ease_in_cubic", "linear", "ease_out_cubic"]
    assert all(s.easing in VERIFIED_PI0_EASINGS for s in sched)
    assert select_pi0_sequence_easing(0, 1) == "ease_in_out_cubic"


def test_easing_curve_endpoints() -> None:
    for name in VERIFIED_PI0_EASINGS:
        assert eval_pi0_easing(name, 0.0) == pytest.approx(0.0)
        assert eval_pi0_easing(name, 1.0) == pytest.approx(1.0)


def test_export_pi0_pair_uses_move_pins_and_verified_easings() -> None:
    pi0_json, pi0_py = export_pi0_pair(
        "wave_test",
        "humanoid",
        [
            Pi0Step(moves={26: 45.0}, speed="M"),
            Pi0Step(moves={26: 0.0}, speed="M"),
        ],
        {26: 0.0},
        {26: 80},
    )
    parsed = json.loads(pi0_json)
    assert "wave_test" in parsed["movements"]
    assert "robot.servos.move_pins(" in pi0_py
    assert "check_stop()" in pi0_py
    assert "ease_in_cubic" in pi0_py
    assert "ease_out_cubic" in pi0_py
    assert "'in_cubic'" not in pi0_py
    assert "'out_cubic'" not in pi0_py


def test_360_blocks_pi0_json_and_gates_python_export() -> None:
    with pytest.raises(ValueError, match="unsupported_control_mode"):
        export_pi0_pair(
            "spin",
            "tire",
            [Pi0Step(moves={20: 30.0})],
            {20: 0.0},
            {20: 80},
            has_continuous_360_channels=True,
        )

    segs = [VelocitySegment360(pin_speeds_norm={20: 0.5, 21: -0.5}, duration_s=1.2)]
    with pytest.raises(PermissionError, match="explicit user calibration confirmation"):
        export_pi0_360_python("drive", segs, {20, 21}, user_confirmed=False)

    code = export_pi0_360_python("drive", segs, {20, 21}, user_confirmed=True)
    assert "move_all_angles" in code
    assert "sleep(1.2)" in code
    assert "0.0 if p in stop_pins else None" in code
