"""Unit tests for builder tree validation and procedural MjSpec + MjVfs compilation."""

from __future__ import annotations

import math
import struct

import mujoco
import pytest

from ninja_motion_lab.builder.mjspec_compiler import compile_assembly
from ninja_motion_lab.builder.tree_validator import validate_assembly_tree
from ninja_motion_lab.schemas.assembly import (
    PrimitiveNode,
    RobotAssembly,
    ServoCalibration180,
    ServoCalibration360,
    ServoModuleNode,
)


def _minimal_binary_stl() -> bytes:
    """Create a valid 4-triangle tetrahedron binary STL (4 vertices, non-zero volume)."""
    header = b"NinjaMotionLab test tetrahedron".ljust(80, b"\x00")
    v0 = (0.0, 0.0, 0.0)
    v1 = (20.0, 0.0, 0.0)
    v2 = (0.0, 20.0, 0.0)
    v3 = (0.0, 0.0, 20.0)
    faces = [
        ((0.0, 0.0, -1.0), v0, v2, v1),
        ((0.0, -1.0, 0.0), v0, v1, v3),
        ((-1.0, 0.0, 0.0), v0, v3, v2),
        ((0.577, 0.577, 0.577), v1, v2, v3),
    ]
    body = b"".join(struct.pack("<12fH", *n, *a, *b, *c, 0) for n, a, b, c in faces)
    return header + struct.pack("<I", len(faces)) + body


def test_compile_mixed_180_and_360_servos_with_mjvfs_stl() -> None:
    assembly = RobotAssembly(
        name="MixedBot",
        primitives=[
            PrimitiveNode(
                id="chassis",
                kind="box",
                size_m=(0.03, 0.03, 0.015),
                mass_kg=0.06,
                mesh_asset="chassis.stl",
            ),
            PrimitiveNode(
                id="arm_link",
                kind="capsule",
                parent_id="servo_arm",
                attach_site="servo_arm_horn_mount",
                pos_m=(0.0, 0.0, 0.02),
                size_m=(0.008, 0.02, 0.0),
                mass_kg=0.015,
            ),
        ],
        servos=[
            ServoModuleNode(
                id="servo_arm",
                joint_name="arm_hinge",
                servo_model="mg90s_180",
                gpio_pin=20,
                parent_id="chassis",
                pos_m=(0.03, 0.0, 0.0),
            ),
            ServoModuleNode(
                id="servo_wheel",
                joint_name="left_wheel",
                servo_model="mg90s_360",
                gpio_pin=21,
                parent_id="chassis",
                pos_m=(-0.03, 0.0, 0.0),
                cal_360=ServoCalibration360(max_rad_s=10.5),
            ),
        ],
    )

    compiled = compile_assembly(assembly, mesh_blobs={"chassis.stl": _minimal_binary_stl()})
    assert compiled.model.nu == 2
    assert set(compiled.gpio_to_actuator.keys()) == {20, 21}
    assert "chassis" in compiled.part_to_body
    assert "servo_arm" in compiled.part_to_body
    assert "robot_root" in compiled.part_to_body
    assert "<mesh" in compiled.xml

    data = mujoco.MjData(compiled.model)
    mujoco.mj_step(compiled.model, data)
    assert data.time > 0.0


def test_tree_validator_detects_cycle_and_unsafe_mesh() -> None:
    cyclic = RobotAssembly(
        name="CycleBot",
        primitives=[
            PrimitiveNode(id="a", kind="box", parent_id="b"),
            PrimitiveNode(id="b", kind="box", parent_id="a", mesh_asset="../etc/passwd"),
        ],
    )
    report = validate_assembly_tree(cyclic)
    assert report.valid is False
    assert any("cycle" in err.lower() for err in report.errors)
    assert any("unsafe mesh_asset" in err.lower() for err in report.errors)

    with pytest.raises(ValueError, match="cycle"):
        compile_assembly(cyclic)


def test_compiled_hinge_joint_ranges_are_in_exact_radians() -> None:
    """Verify MjSpec compiler.degree=False prevents double deg->rad conversion."""
    assembly = RobotAssembly(
        name="RangeCheckBot",
        primitives=[
            PrimitiveNode(id="chassis", kind="box", size_m=(0.03, 0.03, 0.015), mass_kg=0.06),
        ],
        servos=[
            ServoModuleNode(
                id="servo_full",
                joint_name="full_180",
                servo_model="mg90s_180",
                gpio_pin=20,
                parent_id="chassis",
                pos_m=(0.03, 0.0, 0.0),
                cal_180=ServoCalibration180(angle_min_deg=-90.0, angle_max_deg=90.0),
            ),
            ServoModuleNode(
                id="servo_custom",
                joint_name="custom_lim",
                servo_model="mg90s_180",
                gpio_pin=21,
                parent_id="chassis",
                pos_m=(-0.03, 0.0, 0.0),
                cal_180=ServoCalibration180(angle_min_deg=-45.0, angle_max_deg=60.0),
            ),
        ],
    )

    compiled = compile_assembly(assembly)
    j20_id = mujoco.mj_name2id(
        compiled.model, mujoco.mjtObj.mjOBJ_JOINT, compiled.gpio_to_joint[20]
    )
    j21_id = mujoco.mj_name2id(
        compiled.model, mujoco.mjtObj.mjOBJ_JOINT, compiled.gpio_to_joint[21]
    )

    lo20, hi20 = compiled.model.jnt_range[j20_id]
    assert lo20 == pytest.approx(-math.pi / 2.0, abs=1e-4)
    assert hi20 == pytest.approx(math.pi / 2.0, abs=1e-4)

    lo21, hi21 = compiled.model.jnt_range[j21_id]
    assert lo21 == pytest.approx(-math.pi / 4.0, abs=1e-4)
    assert hi21 == pytest.approx(math.pi / 3.0, abs=1e-4)

    # Auto-computed root_z_m should rest gently above floor without underground penetration.
    data = mujoco.MjData(compiled.model)
    mujoco.mj_forward(compiled.model, data)
    root_id = mujoco.mj_name2id(compiled.model, mujoco.mjtObj.mjOBJ_BODY, "robot_root")
    assert 0.014 <= float(data.xpos[root_id][2]) <= 0.025
