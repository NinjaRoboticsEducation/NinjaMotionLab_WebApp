"""Kinematic tree validator: acyclic snap-graph, GPIO 20-27 checks, and asset path safety."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import PurePosixPath

from ninja_motion_lab.schemas.assembly import ALLOWED_SERVO_GPIOS, RobotAssembly


@dataclass
class ValidationReport:
    """Result of validating a RobotAssembly kinematic tree."""

    valid: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    assigned_gpios: list[int] = field(default_factory=list)


def validate_safe_mesh_path(mesh_asset: str) -> bool:
    """Ensure mesh_asset is a safe relative POSIX path with no traversal or drive letter."""
    if not mesh_asset or ":" in mesh_asset or "\\" in mesh_asset:
        return False
    posix = PurePosixPath(mesh_asset)
    return not (posix.is_absolute() or ".." in posix.parts)


def validate_assembly_tree(assembly: RobotAssembly) -> ValidationReport:
    """Check rooted acyclic tree invariants, parent existence, mesh paths, and GPIO pins."""
    errors: list[str] = []
    warnings: list[str] = []

    parent_map: dict[str, str | None] = {}
    for prim in assembly.primitives:
        parent_map[prim.id] = prim.parent_id
        if prim.mesh_asset is not None and not validate_safe_mesh_path(prim.mesh_asset):
            errors.append(f"Primitive '{prim.id}' has unsafe mesh_asset path: {prim.mesh_asset!r}.")

    for servo in assembly.servos:
        parent_map[servo.id] = servo.parent_id
        if servo.gpio_pin not in ALLOWED_SERVO_GPIOS:
            errors.append(f"Servo '{servo.id}' uses invalid GPIO {servo.gpio_pin}.")

    # Check that every referenced parent exists and detect self-parenting or cycles.
    for node_id, parent_id in parent_map.items():
        if parent_id is None:
            continue
        if parent_id == node_id:
            errors.append(f"Node '{node_id}' cannot be parented to itself.")
            continue
        if parent_id not in parent_map:
            errors.append(f"Node '{node_id}' references missing parent_id '{parent_id}'.")

    # Cycle detection via DFS three-color marking (0=unvisited, 1=visiting, 2=done).
    state: dict[str, int] = {nid: 0 for nid in parent_map}
    for node_id in parent_map:
        if state[node_id] != 0:
            continue
        chain: list[str] = []
        cur: str | None = node_id
        while cur is not None and cur in parent_map:
            if state[cur] == 1:
                cycle_start = chain.index(cur) if cur in chain else 0
                cycle_nodes = " -> ".join(chain[cycle_start:] + [cur])
                errors.append(f"Kinematic cycle detected: {cycle_nodes}.")
                break
            if state[cur] == 2:
                break
            state[cur] = 1
            chain.append(cur)
            cur = parent_map[cur]
        for visited in chain:
            state[visited] = 2

    if not assembly.primitives and not assembly.servos:
        warnings.append("Assembly contains no primitives or servos.")

    root_nodes = [nid for nid, pid in parent_map.items() if pid is None]
    if len(root_nodes) > 1:
        warnings.append(
            f"Assembly has {len(root_nodes)} root-level nodes attached to robot_root; "
            "consider snapping sub-parts to a single chassis root."
        )

    assigned_gpios = sorted(s.gpio_pin for s in assembly.servos)
    return ValidationReport(
        valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        assigned_gpios=assigned_gpios,
    )
