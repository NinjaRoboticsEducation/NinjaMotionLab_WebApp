"""MCP stdio server exposing NinjaMotionLab lab.* tools with strict stdout isolation."""

from __future__ import annotations

import logging
import sys
from typing import Any

from mcp.server.mcpserver import MCPServer

from ninja_motion_lab.mcp_server.tools import LabToolContext


def _configure_stderr_logging() -> None:
    """Route all Python logging strictly to stderr so stdout stays 100% pure JSON-RPC."""
    logging.basicConfig(stream=sys.stderr, level=logging.WARNING, force=True)


def create_mcp_server() -> Any:
    """Create and register all Ninja Motion Lab lab.* tools on an MCPServer instance."""
    _configure_stderr_logging()
    ctx = LabToolContext()
    mcp = MCPServer("ninja-motion-lab")

    def lab_list_profiles() -> dict[str, Any]:
        """List bundled Pi0 Humanoid/Spider presets and any saved custom assembly."""
        return ctx.list_profiles()

    def lab_list_modules() -> dict[str, Any]:
        """List 3D Builder primitives and MG90S 180/360 servo catalog modules."""
        return ctx.list_modules()

    def lab_validate_assembly(assembly_json: dict[str, Any]) -> dict[str, Any]:
        """Validate an nml.assembly/1.0 robot (including BCM GPIO 20-27 uniqueness)."""
        return ctx.validate_assembly(assembly_json)

    def lab_save_assembly_revision(
        assembly_json: dict[str, Any],
        profile_id: str = "custom_assembly",
    ) -> dict[str, Any]:
        """Validate and save a custom RobotAssembly revision."""
        return ctx.save_assembly_revision(assembly_json, profile_id=profile_id)

    def lab_compile_robot(assembly_json: dict[str, Any]) -> dict[str, Any]:
        """Validate and compile an nml.assembly/1.0 robot via MjSpec and MjVfs."""
        return ctx.compile_robot(assembly_json)

    def lab_configure_simulation(config_json: dict[str, Any]) -> dict[str, Any]:
        """Update bounded headless MuJoCo simulation config (nml.config/1.0)."""
        return ctx.configure_simulation(config_json)

    def lab_import_movement(
        pi0_defaults_json: dict[str, Any],
        profile_id: str = "pi0_spider",
    ) -> dict[str, Any]:
        """Import a Pi0 defaults movement JSON pack into the workspace."""
        return ctx.import_movement(pi0_defaults_json, profile_id=profile_id)

    def lab_save_movement_revision(movement_json: dict[str, Any]) -> dict[str, Any]:
        """Validate and save an nml.movement/1.0 revision."""
        return ctx.save_movement_revision(movement_json)

    def lab_validate_movement(movement_json: dict[str, Any]) -> dict[str, Any]:
        """Validate an nml.movement/1.0 track and compute deterministic duration_ms."""
        return ctx.validate_movement(movement_json)

    def lab_run_simulation(
        profile_id: str | None = None,
        movement_id: str | None = None,
        assembly_json: dict[str, Any] | None = None,
        gpio_targets_rad: dict[str, float] | None = None,
        steps: int = 250,
    ) -> dict[str, Any]:
        """Run a bounded headless MuJoCo physics simulation and return metrics + result_id."""
        return ctx.run_simulation(
            profile_id=profile_id,
            movement_id=movement_id,
            assembly_json=assembly_json,
            gpio_targets_rad=gpio_targets_rad,
            steps=steps,
        )

    def lab_get_job(job_id: str) -> dict[str, Any]:
        """Retrieve a SimulationJob record by job_id."""
        return ctx.get_job(job_id)

    def lab_cancel_job(job_id: str) -> dict[str, Any]:
        """Mark a SimulationJob as cancelled."""
        return ctx.cancel_job(job_id)

    def lab_get_result(result_id: str) -> dict[str, Any]:
        """Retrieve a SimulationResult record by result_id."""
        return ctx.get_result(result_id)

    def lab_compare_results(result_id_a: str, result_id_b: str) -> dict[str, Any]:
        """Compare RMSE, tilt, and fall outcomes between two SimulationResult IDs."""
        return ctx.compare_results(result_id_a, result_id_b)

    def lab_export_movement(
        profile_id: str,
        movement_id: str,
        confirm_360_calibrated: bool = False,
    ) -> dict[str, Any]:
        """Export paired .pi0.json and SafeExecutor .pi0.py artifacts."""
        return ctx.export_movement(
            profile_id=profile_id,
            movement_id=movement_id,
            confirm_360_calibrated=confirm_360_calibrated,
        )

    def lab_get_device_status() -> dict[str, Any]:
        """Inspect staged BLE physical-test status (AI never moves motors without human click)."""
        return ctx.get_device_status()

    def lab_prepare_physical_test(profile_id: str, movement_id: str) -> dict[str, Any]:
        """Stage a movement for explicit human confirmation in the local UI."""
        return ctx.prepare_physical_test(profile_id=profile_id, movement_id=movement_id)

    def lab_get_physical_test(test_id: str) -> dict[str, Any]:
        """Inspect a staged physical test by test_id."""
        return ctx.get_physical_test(test_id=test_id)

    def lab_stop_physical_test(test_id: str | None = None) -> dict[str, Any]:
        """Stop/abort a staged physical test."""
        return ctx.stop_physical_test(test_id=test_id)

    def lab_stage_save_action(
        action_name: str,
        profile_id: str,
        movement_id: str,
        overwrite: bool = False,
    ) -> dict[str, Any]:
        """Stage a NinjaAgent save_action payload for human confirmation."""
        return ctx.stage_save_action(
            action_name=action_name,
            profile_id=profile_id,
            movement_id=movement_id,
            overwrite=overwrite,
        )

    def lab_send_agent_chat(prompt: str) -> dict[str, Any]:
        """Send a read-only chat query to NinjaAgent with stock Pi0 behavior notice."""
        return ctx.send_agent_chat(prompt=prompt)

    tools: list[tuple[str, Any]] = [
        ("lab.list_profiles", lab_list_profiles),
        ("lab.list_modules", lab_list_modules),
        ("lab.validate_assembly", lab_validate_assembly),
        ("lab.save_assembly_revision", lab_save_assembly_revision),
        ("lab.compile_robot", lab_compile_robot),
        ("lab.configure_simulation", lab_configure_simulation),
        ("lab.import_movement", lab_import_movement),
        ("lab.save_movement_revision", lab_save_movement_revision),
        ("lab.validate_movement", lab_validate_movement),
        ("lab.run_simulation", lab_run_simulation),
        ("lab.get_job", lab_get_job),
        ("lab.cancel_job", lab_cancel_job),
        ("lab.get_result", lab_get_result),
        ("lab.compare_results", lab_compare_results),
        ("lab.export_movement", lab_export_movement),
        ("lab.get_device_status", lab_get_device_status),
        ("lab.prepare_physical_test", lab_prepare_physical_test),
        ("lab.get_physical_test", lab_get_physical_test),
        ("lab.stop_physical_test", lab_stop_physical_test),
        ("lab.stage_save_action", lab_stage_save_action),
        ("lab.send_agent_chat", lab_send_agent_chat),
    ]
    for tool_name, fn in tools:
        mcp.add_tool(fn, name=tool_name)

    return mcp


def run_stdio_server() -> None:
    """Entrypoint called by `python -m ninja_motion_lab.cli mcp`."""
    server = create_mcp_server()
    server.run(transport="stdio")
