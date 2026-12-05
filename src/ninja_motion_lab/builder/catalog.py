"""Primitive and MG90S servo specifications for the 3D Robot Builder catalog."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

# Verified MG90S physical datasheet baseline (22.5 x 12.0 x 28.5 mm, 13.4 g, ~0.18 N*m @ 4.8V).
MG90S_HOUSING_HALF_M: tuple[float, float, float] = (0.01125, 0.0060, 0.01425)
MG90S_FLANGE_HALF_M: tuple[float, float, float] = (0.01625, 0.0060, 0.00125)
MG90S_SHAFT_OFFSET_M: tuple[float, float, float] = (0.0055, 0.0, 0.0155)
MG90S_MASS_KG: float = 0.0134
MG90S_STALL_TORQUE_NM: float = 0.18
MG90S_ARMATURE: float = 5e-5
MG90S_PASSIVE_DAMPING: float = 0.001
MG90S_180_KP: float = 3.5
MG90S_180_DAMPRATIO: float = 0.6
MG90S_360_KV: float = 0.05


@dataclass(frozen=True)
class ModuleSpec:
    """Metadata describing one part available in the 3D Builder palette."""

    id: str
    category: Literal["primitive", "servo"]
    label: str
    default_size_m: tuple[float, float, float]
    default_mass_kg: float
    snap_sites: tuple[str, ...]
    requires_gpio_modal: bool


BUILDER_MODULES: tuple[ModuleSpec, ...] = (
    ModuleSpec(
        id="box",
        category="primitive",
        label="Box",
        default_size_m=(0.02, 0.02, 0.015),
        default_mass_kg=0.025,
        snap_sites=("mount_top", "mount_bottom", "mount_left", "mount_right", "mount_center"),
        requires_gpio_modal=False,
    ),
    ModuleSpec(
        id="sphere",
        category="primitive",
        label="Sphere",
        default_size_m=(0.018, 0.0, 0.0),
        default_mass_kg=0.018,
        snap_sites=("mount_center", "mount_top", "mount_bottom"),
        requires_gpio_modal=False,
    ),
    ModuleSpec(
        id="capsule",
        category="primitive",
        label="Capsule",
        default_size_m=(0.008, 0.02, 0.0),
        default_mass_kg=0.015,
        snap_sites=("mount_top", "mount_bottom", "mount_center"),
        requires_gpio_modal=False,
    ),
    ModuleSpec(
        id="cylinder",
        category="primitive",
        label="Cylinder",
        default_size_m=(0.015, 0.008, 0.0),
        default_mass_kg=0.016,
        snap_sites=("mount_top", "mount_bottom", "mount_center"),
        requires_gpio_modal=False,
    ),
    ModuleSpec(
        id="mg90s_180",
        category="servo",
        label="MG90S 180° Positional Servo",
        default_size_m=MG90S_HOUSING_HALF_M,
        default_mass_kg=MG90S_MASS_KG,
        snap_sites=("mount_bottom", "mount_side_L", "mount_side_R", "horn_mount"),
        requires_gpio_modal=True,
    ),
    ModuleSpec(
        id="mg90s_360",
        category="servo",
        label="MG90S 360° Continuous Servo",
        default_size_m=MG90S_HOUSING_HALF_M,
        default_mass_kg=MG90S_MASS_KG,
        snap_sites=("mount_bottom", "mount_side_L", "mount_side_R", "horn_mount"),
        requires_gpio_modal=True,
    ),
)


def list_builder_modules() -> list[dict[str, object]]:
    """Serialize builder catalog modules for REST and MCP tools."""
    return [
        {
            "id": m.id,
            "category": m.category,
            "label": m.label,
            "default_size_m": list(m.default_size_m),
            "default_mass_kg": m.default_mass_kg,
            "snap_sites": list(m.snap_sites),
            "requires_gpio_modal": m.requires_gpio_modal,
        }
        for m in BUILDER_MODULES
    ]
