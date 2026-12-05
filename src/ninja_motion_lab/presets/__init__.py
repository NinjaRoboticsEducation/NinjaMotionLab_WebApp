"""Bundled NinjaRobotPi0 Humanoid (37 moves) and Spider (20 moves) presets."""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from ninja_motion_lab.exporters.pi0_importer import import_pi0_defaults_file
from ninja_motion_lab.schemas.assembly import (
    PrimitiveNode,
    RobotAssembly,
    ServoCalibration180,
    ServoModuleNode,
)
from ninja_motion_lab.schemas.movement import MovementDocument
from ninja_motion_lab.schemas.profile import (
    BuiltinMovementSummary,
    JointDescriptor,
    ProfileSummary,
    RobotProfile,
)

PRESETS_DIR = Path(__file__).resolve().parent


@dataclass(frozen=True)
class PresetBundle:
    """Complete preset: RobotProfile, root height, movements, and STL asset directory."""

    profile: RobotProfile
    root_z_m: float
    movements: dict[str, MovementDocument]
    assets_dir: Path


def _quat_from_euler_xyz(
    rx_deg: float, ry_deg: float, rz_deg: float
) -> tuple[float, float, float, float]:
    """Convert XYZ Euler angles (degrees) to normalized wxyz quaternion."""
    cx, sx = math.cos(math.radians(rx_deg) * 0.5), math.sin(math.radians(rx_deg) * 0.5)
    cy, sy = math.cos(math.radians(ry_deg) * 0.5), math.sin(math.radians(ry_deg) * 0.5)
    cz, sz = math.cos(math.radians(rz_deg) * 0.5), math.sin(math.radians(rz_deg) * 0.5)
    w = cx * cy * cz + sx * sy * sz
    x = sx * cy * cz - cx * sy * sz
    y = cx * sy * cz + sx * cy * sz
    z = cx * cy * sz - sx * sy * cz
    return (round(w, 6), round(x, 6), round(y, 6), round(z, 6))


def build_pi0_spider_assembly() -> RobotAssembly:
    """Build playable 8-servo NinjaRobotPi0 Spider assembly on BCM GPIO 20..27."""
    primitives: list[PrimitiveNode] = [
        PrimitiveNode(
            id="spider_chassis",
            kind="box",
            parent_id=None,
            pos_m=(0.0, 0.0, 0.0),
            size_m=(0.036, 0.036, 0.018),
            mass_kg=0.095,
            rgba=(0.18, 0.21, 0.26, 1.0),
        ),
        PrimitiveNode(
            id="spider_top_shell",
            kind="box",
            parent_id="spider_chassis",
            attach_site="spider_chassis_top",
            pos_m=(0.0, 0.0, 0.022),
            size_m=(0.032, 0.032, 0.008),
            mass_kg=0.025,
            rgba=(0.16, 0.48, 0.78, 1.0),
        ),
    ]

    # (leg_id, hip_gpio, hip_name, foot_gpio, foot_name, x_sign, y_sign, yaw_deg)
    legs = [
        ("fl", 25, "left_front_leg", 24, "left_front_foot", 1.0, 1.0, 45.0),
        ("rl", 20, "left_rear_leg", 21, "left_rear_foot", -1.0, 1.0, 135.0),
        ("rr", 23, "right_rear_leg", 22, "right_rear_foot", -1.0, -1.0, -135.0),
        ("fr", 27, "right_front_leg", 26, "right_front_foot", 1.0, -1.0, -45.0),
    ]

    servos: list[ServoModuleNode] = []
    for tag, hip_gpio, hip_name, foot_gpio, foot_name, sx, sy, yaw_deg in legs:
        hip_id = f"servo_{hip_name}"
        femur_id = f"femur_{tag}"
        foot_id = f"servo_{foot_name}"
        tibia_id = f"tibia_{tag}"

        servos.append(
            ServoModuleNode(
                id=hip_id,
                joint_name=hip_name,
                servo_model="mg90s_180",
                gpio_pin=hip_gpio,
                mounting_sign=1,
                parent_id="spider_chassis",
                attach_site="spider_chassis_center",
                pos_m=(sx * 0.038, sy * 0.038, -0.004),
                quat_wxyz=_quat_from_euler_xyz(0.0, 0.0, yaw_deg),
                cal_180=ServoCalibration180(),
            )
        )
        primitives.append(
            PrimitiveNode(
                id=femur_id,
                kind="box",
                parent_id=hip_id,
                attach_site=f"{hip_id}_horn_mount",
                pos_m=(0.020, 0.0, 0.004),
                size_m=(0.018, 0.008, 0.006),
                mass_kg=0.012,
                rgba=(0.76, 0.80, 0.85, 1.0),
            )
        )
        servos.append(
            ServoModuleNode(
                id=foot_id,
                joint_name=foot_name,
                servo_model="mg90s_180",
                gpio_pin=foot_gpio,
                mounting_sign=1,
                parent_id=femur_id,
                attach_site=f"{femur_id}_right",
                pos_m=(0.022, 0.0, -0.004),
                quat_wxyz=_quat_from_euler_xyz(90.0, 0.0, 0.0),
                cal_180=ServoCalibration180(),
            )
        )
        primitives.append(
            PrimitiveNode(
                id=tibia_id,
                kind="capsule",
                parent_id=foot_id,
                attach_site=f"{foot_id}_horn_mount",
                pos_m=(0.012, -0.028, 0.0),
                quat_wxyz=_quat_from_euler_xyz(90.0, 0.0, 0.0),
                size_m=(0.007, 0.024, 0.0),
                mass_kg=0.014,
                rgba=(0.24, 0.56, 0.88, 1.0),
            )
        )

    return RobotAssembly(
        name="Pi0 Spider",
        floating_base=True,
        primitives=primitives,
        servos=servos,
    )


def build_pi0_humanoid_assembly() -> RobotAssembly:
    """Build playable 8-servo NinjaRobotPi0 Humanoid assembly on BCM GPIO 20..27."""
    primitives: list[PrimitiveNode] = [
        PrimitiveNode(
            id="humanoid_torso",
            kind="box",
            parent_id=None,
            pos_m=(0.0, 0.0, 0.0),
            size_m=(0.032, 0.038, 0.036),
            mass_kg=0.115,
            rgba=(0.18, 0.22, 0.28, 1.0),
        ),
        PrimitiveNode(
            id="humanoid_head",
            kind="box",
            parent_id="humanoid_torso",
            attach_site="humanoid_torso_top",
            pos_m=(0.0, 0.0, 0.048),
            size_m=(0.026, 0.028, 0.018),
            mass_kg=0.030,
            rgba=(0.22, 0.52, 0.84, 1.0),
        ),
    ]

    servos: list[ServoModuleNode] = [
        # Hips (GPIO 20 = Left Hip, GPIO 21 = Right Hip)
        ServoModuleNode(
            id="servo_left_hip",
            joint_name="left_hip",
            servo_model="mg90s_180",
            gpio_pin=20,
            mounting_sign=1,
            parent_id="humanoid_torso",
            attach_site="humanoid_torso_bottom",
            pos_m=(0.0, 0.022, -0.042),
            quat_wxyz=_quat_from_euler_xyz(0.0, 0.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        ServoModuleNode(
            id="servo_right_hip",
            joint_name="right_hip",
            servo_model="mg90s_180",
            gpio_pin=21,
            mounting_sign=1,
            parent_id="humanoid_torso",
            attach_site="humanoid_torso_bottom",
            pos_m=(0.0, -0.022, -0.042),
            quat_wxyz=_quat_from_euler_xyz(0.0, 0.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        # Feet (GPIO 22 = Left Foot, GPIO 23 = Right Foot)
        ServoModuleNode(
            id="servo_left_foot",
            joint_name="left_foot",
            servo_model="mg90s_180",
            gpio_pin=22,
            mounting_sign=1,
            parent_id="leg_left",
            attach_site="leg_left_bottom",
            pos_m=(0.0, 0.0, -0.024),
            quat_wxyz=_quat_from_euler_xyz(0.0, 90.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        ServoModuleNode(
            id="servo_right_foot",
            joint_name="right_foot",
            servo_model="mg90s_180",
            gpio_pin=23,
            mounting_sign=1,
            parent_id="leg_right",
            attach_site="leg_right_bottom",
            pos_m=(0.0, 0.0, -0.024),
            quat_wxyz=_quat_from_euler_xyz(0.0, 90.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        # Shoulders (GPIO 24 = Left Shoulder, GPIO 25 = Right Shoulder)
        ServoModuleNode(
            id="servo_left_shoulder",
            joint_name="left_shoulder",
            servo_model="mg90s_180",
            gpio_pin=24,
            mounting_sign=1,
            parent_id="humanoid_torso",
            attach_site="humanoid_torso_left",
            pos_m=(0.0, 0.044, 0.014),
            quat_wxyz=_quat_from_euler_xyz(90.0, 0.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        ServoModuleNode(
            id="servo_right_shoulder",
            joint_name="right_shoulder",
            servo_model="mg90s_180",
            gpio_pin=25,
            mounting_sign=-1,
            parent_id="humanoid_torso",
            attach_site="humanoid_torso_right",
            pos_m=(0.0, -0.044, 0.014),
            quat_wxyz=_quat_from_euler_xyz(-90.0, 0.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        # Arms (GPIO 26 = Left Arm, GPIO 27 = Right Arm)
        ServoModuleNode(
            id="servo_left_arm",
            joint_name="left_arm",
            servo_model="mg90s_180",
            gpio_pin=26,
            mounting_sign=1,
            parent_id="servo_left_shoulder",
            attach_site="servo_left_shoulder_horn_mount",
            pos_m=(0.0, 0.0, 0.022),
            quat_wxyz=_quat_from_euler_xyz(0.0, 90.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
        ServoModuleNode(
            id="servo_right_arm",
            joint_name="right_arm",
            servo_model="mg90s_180",
            gpio_pin=27,
            mounting_sign=-1,
            parent_id="servo_right_shoulder",
            attach_site="servo_right_shoulder_horn_mount",
            pos_m=(0.0, 0.0, 0.022),
            quat_wxyz=_quat_from_euler_xyz(0.0, 90.0, 0.0),
            cal_180=ServoCalibration180(),
        ),
    ]

    primitives.extend(
        [
            PrimitiveNode(
                id="leg_left",
                kind="box",
                parent_id="servo_left_hip",
                attach_site="servo_left_hip_horn_mount",
                pos_m=(0.0, 0.0, -0.020),
                size_m=(0.012, 0.012, 0.016),
                mass_kg=0.018,
                rgba=(0.78, 0.82, 0.86, 1.0),
            ),
            PrimitiveNode(
                id="leg_right",
                kind="box",
                parent_id="servo_right_hip",
                attach_site="servo_right_hip_horn_mount",
                pos_m=(0.0, 0.0, -0.020),
                size_m=(0.012, 0.012, 0.016),
                mass_kg=0.018,
                rgba=(0.78, 0.82, 0.86, 1.0),
            ),
            PrimitiveNode(
                id="foot_plate_left",
                kind="box",
                parent_id="servo_left_foot",
                attach_site="servo_left_foot_horn_mount",
                pos_m=(0.012, 0.0, 0.016),
                size_m=(0.005, 0.020, 0.028),
                mass_kg=0.022,
                rgba=(0.24, 0.56, 0.88, 1.0),
            ),
            PrimitiveNode(
                id="foot_plate_right",
                kind="box",
                parent_id="servo_right_foot",
                attach_site="servo_right_foot_horn_mount",
                pos_m=(0.012, 0.0, 0.016),
                size_m=(0.005, 0.020, 0.028),
                mass_kg=0.022,
                rgba=(0.24, 0.56, 0.88, 1.0),
            ),
            PrimitiveNode(
                id="forearm_left",
                kind="capsule",
                parent_id="servo_left_arm",
                attach_site="servo_left_arm_horn_mount",
                pos_m=(0.0, 0.0, 0.026),
                size_m=(0.008, 0.020, 0.0),
                mass_kg=0.014,
                rgba=(0.78, 0.82, 0.86, 1.0),
            ),
            PrimitiveNode(
                id="forearm_right",
                kind="capsule",
                parent_id="servo_right_arm",
                attach_site="servo_right_arm_horn_mount",
                pos_m=(0.0, 0.0, 0.026),
                size_m=(0.008, 0.020, 0.0),
                mass_kg=0.014,
                rgba=(0.78, 0.82, 0.86, 1.0),
            ),
        ]
    )

    return RobotAssembly(
        name="Pi0 Humanoid",
        floating_base=True,
        primitives=primitives,
        servos=servos,
    )


def build_profile_summary(
    profile_id: str,
    robot_type: str,
    assembly: RobotAssembly,
    movements: list[MovementDocument],
) -> ProfileSummary:
    """Create a ProfileSummary matching api_and_ui_contract.md."""
    joints = [
        JointDescriptor(
            name=s.joint_name,
            label=s.joint_name.replace("_", " ").capitalize(),
            gpio_pin=s.gpio_pin,
            control_mode="position" if s.servo_model == "mg90s_180" else "velocity",
        )
        for s in assembly.servos
    ]
    builtin_items = [
        BuiltinMovementSummary(id=m.id, label=m.label, step_count=len(m.steps))
        for m in movements
        if m.origin == "builtin"
    ]
    rt_literal = robot_type if robot_type in ("humanoid", "spider", "tire") else "custom"
    return ProfileSummary(
        id=profile_id,
        name=assembly.name,
        robot_type=rt_literal,  # type: ignore[arg-type]
        version="1.0.0",
        joint_count=len(joints),
        confidence_label="Estimated model",
        joints=joints,
        builtin_movement_count=len(builtin_items),
        builtin_movements=builtin_items,
    )


@lru_cache(maxsize=4)
def load_preset_bundle(profile_id: str) -> PresetBundle:
    """Load a bundled Pi0 preset ('pi0_spider' or 'pi0_humanoid') with all defaults."""
    if profile_id == "pi0_spider":
        assembly = build_pi0_spider_assembly()
        defaults_path = PRESETS_DIR / "pi0_spider" / "spider_defaults.json"
        assets_dir = PRESETS_DIR / "pi0_spider" / "assets"
        root_z_m = 0.049
        robot_type = "spider"
    elif profile_id == "pi0_humanoid":
        assembly = build_pi0_humanoid_assembly()
        defaults_path = PRESETS_DIR / "pi0_humanoid" / "humanoid_defaults.json"
        assets_dir = PRESETS_DIR / "pi0_humanoid" / "assets"
        root_z_m = 0.094
        robot_type = "humanoid"
    else:
        raise KeyError(f"Unknown preset profile_id: {profile_id!r}")

    speed_limits = {
        s.gpio_pin: (s.cal_180.speed_percent if s.cal_180 else 80) for s in assembly.servos
    }
    docs = import_pi0_defaults_file(defaults_path, profile_id, speed_limits)
    summary = build_profile_summary(profile_id, robot_type, assembly, docs)
    profile = RobotProfile(
        summary=summary,
        assembly=assembly,
        speed_limits_percent=speed_limits,
    )
    return PresetBundle(
        profile=profile,
        root_z_m=root_z_m,
        movements={d.id: d for d in docs},
        assets_dir=assets_dir,
    )


def list_builtin_presets() -> list[PresetBundle]:
    """Return all bundled Pi0 presets in canonical UI order (Spider first, then Humanoid)."""
    return [load_preset_bundle("pi0_spider"), load_preset_bundle("pi0_humanoid")]


def load_preset_stl_assets(profile_id: str) -> dict[str, bytes]:
    """Load bundled STL asset blobs for a preset into memory for MjVfs or .nml.zip."""
    bundle = load_preset_bundle(profile_id)
    if not bundle.assets_dir.exists():
        return {}
    return {p.name: p.read_bytes() for p in sorted(bundle.assets_dir.glob("*.stl")) if p.is_file()}
