"""Builder catalog, tree validator, and procedural MjSpec/MjVfs compiler."""

from __future__ import annotations

from ninja_motion_lab.builder.catalog import (
    MG90S_FLANGE_HALF_M,
    MG90S_HOUSING_HALF_M,
    MG90S_MASS_KG,
    MG90S_SHAFT_OFFSET_M,
    MG90S_STALL_TORQUE_NM,
    ModuleSpec,
    list_builder_modules,
)
from ninja_motion_lab.builder.mjspec_compiler import CompiledRobot, compile_assembly
from ninja_motion_lab.builder.tree_validator import ValidationReport, validate_assembly_tree

__all__ = [
    "MG90S_FLANGE_HALF_M",
    "MG90S_HOUSING_HALF_M",
    "MG90S_MASS_KG",
    "MG90S_SHAFT_OFFSET_M",
    "MG90S_STALL_TORQUE_NM",
    "ModuleSpec",
    "list_builder_modules",
    "CompiledRobot",
    "compile_assembly",
    "ValidationReport",
    "validate_assembly_tree",
]
