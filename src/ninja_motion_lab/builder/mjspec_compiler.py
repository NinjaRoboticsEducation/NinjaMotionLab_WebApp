"""Procedural MjSpec + MjVfs compiler for NinjaMotionLab assemblies."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Literal

import mujoco

from ninja_motion_lab.builder.catalog import (
    MG90S_180_DAMPRATIO,
    MG90S_180_KP,
    MG90S_360_KV,
    MG90S_ARMATURE,
    MG90S_FLANGE_HALF_M,
    MG90S_HOUSING_HALF_M,
    MG90S_MASS_KG,
    MG90S_PASSIVE_DAMPING,
    MG90S_SHAFT_OFFSET_M,
    MG90S_STALL_TORQUE_NM,
)
from ninja_motion_lab.builder.tree_validator import validate_assembly_tree
from ninja_motion_lab.schemas.assembly import PrimitiveNode, RobotAssembly, ServoModuleNode

_GEOM_TYPE_MAP: dict[str, Any] = {
    "box": mujoco.mjtGeom.mjGEOM_BOX,
    "sphere": mujoco.mjtGeom.mjGEOM_SPHERE,
    "capsule": mujoco.mjtGeom.mjGEOM_CAPSULE,
    "cylinder": mujoco.mjtGeom.mjGEOM_CYLINDER,
}


@dataclass(frozen=True)
class CompiledRobot:
    """Compiled MuJoCo model paired with joint/actuator/body lookup tables."""

    model: Any
    xml: str
    gpio_to_actuator: dict[int, str]
    gpio_to_joint: dict[int, str]
    part_to_body: dict[str, str]
    gpio_to_control_mode: dict[int, Literal["position", "velocity"]] = field(default_factory=dict)


def _build_mg90s_subspec(servo: ServoModuleNode) -> Any:
    """Create a reusable composite MjSpec (Stator + Rotor/Horn) for one MG90S servo."""
    sub = mujoco.MjSpec()
    sub.compiler.degree = False
    sub.copy_during_attach = True

    stator = sub.worldbody.add_body(name="stator")
    stator.mass = MG90S_MASS_KG * 0.85
    stator.inertia = [1.0e-6, 1.0e-6, 1.0e-6]
    stator.add_geom(
        name="housing",
        type=mujoco.mjtGeom.mjGEOM_BOX,
        size=list(MG90S_HOUSING_HALF_M),
        rgba=[0.18, 0.22, 0.28, 1.0],
        contype=1,
        conaffinity=1,
    )
    stator.add_geom(
        name="flange",
        type=mujoco.mjtGeom.mjGEOM_BOX,
        pos=[0.0, 0.0, 0.006],
        size=list(MG90S_FLANGE_HALF_M),
        rgba=[0.22, 0.26, 0.34, 1.0],
    )
    stator.add_site(name="mount_bottom", pos=[0.0, 0.0, -MG90S_HOUSING_HALF_M[2]], size=[0.002] * 3)
    stator.add_site(name="mount_side_L", pos=[0.0, MG90S_HOUSING_HALF_M[1], 0.0], size=[0.002] * 3)
    stator.add_site(name="mount_side_R", pos=[0.0, -MG90S_HOUSING_HALF_M[1], 0.0], size=[0.002] * 3)

    rotor = stator.add_body(name="rotor", pos=list(MG90S_SHAFT_OFFSET_M))
    rotor.mass = MG90S_MASS_KG * 0.15
    rotor.inertia = [2.0e-7, 2.0e-7, 2.0e-7]

    joint_kwargs: dict[str, object] = {
        "name": "hinge",
        "type": mujoco.mjtJoint.mjJNT_HINGE,
        "axis": [0.0, 0.0, float(servo.mounting_sign)],
        "armature": MG90S_ARMATURE,
        "damping": MG90S_PASSIVE_DAMPING,
    }
    if servo.servo_model == "mg90s_180" and servo.cal_180 is not None:
        lo_rad = math.radians(servo.cal_180.angle_min_deg)
        hi_rad = math.radians(servo.cal_180.angle_max_deg)
        joint_kwargs.update({"limited": True, "range": [lo_rad, hi_rad]})
    else:
        joint_kwargs.update({"limited": False})

    rotor.add_joint(**joint_kwargs)
    rotor.add_geom(
        name="horn",
        type=mujoco.mjtGeom.mjGEOM_CYLINDER,
        size=[0.004, 0.0015, 0.0],
        rgba=[0.90, 0.90, 0.92, 1.0],
    )
    rotor.add_site(name="horn_mount", pos=[0.0, 0.0, 0.002], size=[0.002] * 3)
    return sub


def _topological_nodes(
    assembly: RobotAssembly,
) -> list[tuple[str, PrimitiveNode | ServoModuleNode]]:
    """Order primitives and servos so every parent is processed before its children."""
    nodes_by_id: dict[str, tuple[str, PrimitiveNode | ServoModuleNode]] = {}
    for prim in assembly.primitives:
        nodes_by_id[prim.id] = ("primitive", prim)
    for servo in assembly.servos:
        nodes_by_id[servo.id] = ("servo", servo)

    ordered: list[tuple[str, PrimitiveNode | ServoModuleNode]] = []
    visited: set[str] = set()

    def visit(nid: str) -> None:
        if nid in visited:
            return
        kind, node = nodes_by_id[nid]
        pid = node.parent_id
        if pid is not None and pid in nodes_by_id:
            visit(pid)
        visited.add(nid)
        ordered.append((kind, node))

    for nid in nodes_by_id:
        visit(nid)
    return ordered


def _compute_min_geom_z(model: Any) -> float:
    """Return the lowest world-frame Z coordinate across all non-plane geoms at qpos0."""
    data = mujoco.MjData(model)
    mujoco.mj_forward(model, data)
    min_z = float("inf")
    for idx in range(int(model.ngeom)):
        gtype = int(model.geom_type[idx])
        if gtype == int(mujoco.mjtGeom.mjGEOM_PLANE):
            continue
        pos_z = float(data.geom_xpos[idx][2])
        xmat = data.geom_xmat[idx].reshape(3, 3)
        size = model.geom_size[idx]
        if gtype == int(mujoco.mjtGeom.mjGEOM_BOX):
            half_z = sum(abs(float(xmat[2, k])) * float(size[k]) for k in range(3))
        elif gtype == int(mujoco.mjtGeom.mjGEOM_SPHERE):
            half_z = float(size[0])
        elif gtype == int(mujoco.mjtGeom.mjGEOM_CAPSULE):
            half_z = abs(float(xmat[2, 2])) * float(size[1]) + float(size[0])
        elif gtype == int(mujoco.mjtGeom.mjGEOM_CYLINDER):
            zz = float(xmat[2, 2])
            half_z = abs(zz) * float(size[1]) + math.sqrt(max(0.0, 1.0 - zz * zz)) * float(size[0])
        else:
            half_z = float(model.geom_rbound[idx])
        z_lo = pos_z - half_z
        if z_lo < min_z:
            min_z = z_lo
    return min_z if math.isfinite(min_z) else 0.0


def compile_assembly(
    assembly: RobotAssembly,
    mesh_blobs: Mapping[str, bytes] | None = None,
    *,
    root_z_m: float | None = None,
    timestep_s: float = 0.002,
) -> CompiledRobot:
    """Compile a validated RobotAssembly into an in-memory MjModel using MjSpec and MjVfs."""
    if not math.isfinite(timestep_s) or not (0.0001 < timestep_s <= 0.02):
        raise ValueError(f"timestep_s must be finite and within (0.0001, 0.02], got {timestep_s}.")

    report = validate_assembly_tree(assembly)
    if not report.valid:
        raise ValueError("; ".join(report.errors))

    spec = mujoco.MjSpec()
    spec.compiler.degree = False
    spec.modelname = assembly.name
    spec.option.timestep = float(timestep_s)
    spec.option.integrator = mujoco.mjtIntegrator.mjINT_IMPLICITFAST
    spec.compiler.inertiafromgeom = mujoco.mjtInertiaFromGeom.mjINERTIAFROMGEOM_AUTO

    # Forward-compatibility guard: savecompiled/savecanonical were added in MuJoCo 3.16.0.
    if hasattr(spec.compiler, "savecompiled"):
        spec.compiler.savecompiled = False
    if hasattr(spec.compiler, "savecanonical"):
        spec.compiler.savecanonical = False

    # Floor plane with realistic PLA/rubber contact friction.
    spec.worldbody.add_geom(
        name="floor",
        type=mujoco.mjtGeom.mjGEOM_PLANE,
        size=[0.0, 0.0, 0.05],
        rgba=[0.85, 0.87, 0.90, 1.0],
        friction=[0.8, 0.01, 0.001],
    )

    initial_root_z = float(root_z_m) if root_z_m is not None else 0.0
    root_body = spec.worldbody.add_body(name="robot_root", pos=[0.0, 0.0, initial_root_z])
    if assembly.floating_base:
        root_body.add_freejoint(name="root_freejoint")

    body_index: dict[str, Any] = {"__root__": root_body}
    part_to_body: dict[str, str] = {"robot_root": "robot_root"}
    gpio_to_actuator: dict[int, str] = {}
    gpio_to_joint: dict[int, str] = {}
    gpio_to_control_mode: dict[int, Literal["position", "velocity"]] = {}
    added_meshes: set[str] = set()

    for node_kind, node in _topological_nodes(assembly):
        if node_kind == "primitive":
            assert isinstance(node, PrimitiveNode)
            parent_body = body_index.get(node.parent_id or "__root__", root_body)
            body = parent_body.add_body(
                name=node.id,
                pos=list(node.pos_m),
                quat=list(node.quat_wxyz),
            )
            geom_kwargs: dict[str, object] = {
                "name": f"{node.id}_geom",
                "type": _GEOM_TYPE_MAP[node.kind],
                "size": list(node.size_m),
                "mass": node.mass_kg,
                "rgba": list(node.rgba),
            }
            if node.mesh_asset and mesh_blobs and node.mesh_asset in mesh_blobs:
                mesh_name = f"mesh_{node.id}"
                if mesh_name not in added_meshes:
                    spec.add_mesh(name=mesh_name, file=node.mesh_asset, scale=[0.001, 0.001, 0.001])
                    added_meshes.add(mesh_name)
                geom_kwargs["type"] = mujoco.mjtGeom.mjGEOM_MESH
                geom_kwargs["meshname"] = mesh_name
                geom_kwargs.pop("size", None)
            body.add_geom(**geom_kwargs)
            body.add_site(name=f"{node.id}_mount", size=[0.002] * 3)
            body_index[node.id] = body
            part_to_body[node.id] = node.id
        else:
            assert isinstance(node, ServoModuleNode)
            parent_body = body_index.get(node.parent_id or "__root__", root_body)
            mount_site = parent_body.add_site(
                name=f"{node.id}_mount_site",
                pos=list(node.pos_m),
                quat=list(node.quat_wxyz),
                size=[0.0015] * 3,
            )
            sub = _build_mg90s_subspec(node)
            prefix = f"{node.joint_name}_"
            spec.attach(sub, prefix=prefix, site=mount_site)

            joint_full_name = f"{prefix}hinge"
            actuator_name = f"act_gpio{node.gpio_pin}_{node.joint_name}"
            gpio_to_joint[node.gpio_pin] = joint_full_name
            gpio_to_actuator[node.gpio_pin] = actuator_name
            gpio_to_control_mode[node.gpio_pin] = (
                "position" if node.servo_model == "mg90s_180" else "velocity"
            )

            rotor_body = spec.body(f"{prefix}rotor")
            body_index[node.id] = rotor_body
            part_to_body[node.id] = f"{prefix}stator"
            part_to_body[f"{node.id}_rotor"] = f"{prefix}rotor"

            if node.servo_model == "mg90s_180" and node.cal_180 is not None:
                lo_rad = math.radians(node.cal_180.angle_min_deg)
                hi_rad = math.radians(node.cal_180.angle_max_deg)
                act = spec.add_actuator(
                    name=actuator_name,
                    target=joint_full_name,
                    trntype=mujoco.mjtTrn.mjTRN_JOINT,
                )
                act.set_to_position(kp=MG90S_180_KP, dampratio=MG90S_180_DAMPRATIO)
                act.forcerange = [-MG90S_STALL_TORQUE_NM, MG90S_STALL_TORQUE_NM]
                act.ctrlrange = [lo_rad, hi_rad]
            else:
                max_vel = node.cal_360.max_rad_s if node.cal_360 else 10.5
                act = spec.add_actuator(
                    name=actuator_name,
                    target=joint_full_name,
                    trntype=mujoco.mjtTrn.mjTRN_JOINT,
                )
                act.set_to_velocity(kv=MG90S_360_KV)
                act.forcerange = [-MG90S_STALL_TORQUE_NM, MG90S_STALL_TORQUE_NM]
                act.ctrlrange = [-max_vel, max_vel]

    # Ensure root_body has a small inertial mass even if empty so MuJoCo compiles cleanly.
    if not assembly.primitives and not assembly.servos:
        root_body.add_geom(
            name="placeholder_root",
            type=mujoco.mjtGeom.mjGEOM_BOX,
            size=[0.01, 0.01, 0.01],
            mass=0.01,
            rgba=[0.5, 0.5, 0.5, 1.0],
        )

    with mujoco.MjVfs() as vfs:
        for rel_path, blob in (mesh_blobs or {}).items():
            vfs[rel_path] = blob
        model = spec.compile(vfs=vfs)
        if root_z_m is None:
            min_z = _compute_min_geom_z(model)
            safe_root_z = round(max(0.005, -min_z + 0.0015), 5)
            root_body.pos = [0.0, 0.0, safe_root_z]
            model = spec.compile(vfs=vfs)

    if mesh_blobs:
        spec.assets = dict(mesh_blobs)
    xml_str = spec.to_xml()

    return CompiledRobot(
        model=model,
        xml=xml_str,
        gpio_to_actuator=gpio_to_actuator,
        gpio_to_joint=gpio_to_joint,
        part_to_body=part_to_body,
        gpio_to_control_mode=gpio_to_control_mode,
    )
