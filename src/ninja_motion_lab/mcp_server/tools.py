"""Stateful lab.* MCP tool implementations with human-confirmed BLE staging."""

from __future__ import annotations

import time
import uuid
from pathlib import Path
from typing import Any

import mujoco

from ninja_motion_lab.ble.client import STOCK_PI0_CHAT_NOTE
from ninja_motion_lab.ble.staging_store import StagedBleStore
from ninja_motion_lab.builder.catalog import list_builder_modules
from ninja_motion_lab.builder.mjspec_compiler import compile_assembly
from ninja_motion_lab.builder.tree_validator import validate_assembly_tree
from ninja_motion_lab.engine.runtime import HeadlessMuJoCoRunner, evaluate_simulation_pass
from ninja_motion_lab.engine.supervisor import ResourceLimitError, RunSupervisor
from ninja_motion_lab.engine.trajectory import TrajectoryScheduler
from ninja_motion_lab.exporters.pi0_exporter import (
    Pi0Step,
    VelocitySegment360,
    build_pi0_360_calibration_json,
    compile_pi0_schedule,
    export_pi0_360_python,
    export_pi0_pair,
)
from ninja_motion_lab.exporters.pi0_importer import import_pi0_defaults_dict
from ninja_motion_lab.presets import list_builtin_presets, load_preset_bundle
from ninja_motion_lab.schemas.assembly import RobotAssembly, ServoCalibration360
from ninja_motion_lab.schemas.movement import (
    EvidenceState,
    MovementDocument,
    compute_assembly_sha256,
    compute_movement_sha256,
    validate_movement_against_assembly,
)
from ninja_motion_lab.schemas.simulation import SimulationConfig, SimulationJob, SimulationResult


class LabToolContext:
    """In-memory workspace backing the lab.* MCP tools with shared BLE staging."""

    def __init__(self, *, state_dir: Path | None = None) -> None:
        self.sim_config = SimulationConfig()
        self.assemblies: dict[str, RobotAssembly] = {}
        self.movements: dict[str, MovementDocument] = {}
        self.jobs: dict[str, SimulationJob] = {}
        self.results: dict[str, SimulationResult] = {}
        self.staged_tests: dict[str, dict[str, object]] = {}
        self.staged_actions: dict[str, dict[str, object]] = {}
        self.staging_store = StagedBleStore(state_dir=state_dir)
        self._active_supervisors: dict[str, RunSupervisor] = {}

        for bundle in list_builtin_presets():
            self.assemblies[bundle.profile.summary.id] = bundle.profile.assembly
            for m_id, doc in bundle.movements.items():
                self.movements[f"{bundle.profile.summary.id}:{m_id}"] = doc

    def list_profiles(self) -> dict[str, Any]:
        profiles = [b.profile.summary.model_dump(mode="json") for b in list_builtin_presets()]
        if "custom_assembly" in self.assemblies:
            asm = self.assemblies["custom_assembly"]
            profiles.append(
                {
                    "id": "custom_assembly",
                    "name": asm.name,
                    "robot_type": "custom",
                    "version": "1.0.0",
                    "joint_count": len(asm.servos),
                    "confidence_label": "Estimated model",
                    "builtin_movement_count": 0,
                }
            )
        return {"ok": True, "profiles": profiles}

    def list_modules(self) -> dict[str, Any]:
        return {"ok": True, "modules": list_builder_modules()}

    def validate_assembly(self, assembly_json: dict[str, Any]) -> dict[str, Any]:
        try:
            assembly = RobotAssembly.model_validate(assembly_json)
            report = validate_assembly_tree(assembly)
            return {
                "ok": report.valid,
                "isError": not report.valid,
                "robot_name": assembly.name,
                "servo_pins": report.assigned_gpios,
                "primitive_count": len(assembly.primitives),
                "errors": report.errors,
                "warnings": report.warnings,
            }
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def save_assembly_revision(
        self,
        assembly_json: dict[str, Any],
        profile_id: str = "custom_assembly",
    ) -> dict[str, Any]:
        try:
            assembly = RobotAssembly.model_validate(assembly_json)
            report = validate_assembly_tree(assembly)
            if not report.valid:
                return {"ok": False, "isError": True, "errors": report.errors}
            self.assemblies[profile_id] = assembly
            return {
                "ok": True,
                "profile_id": profile_id,
                "robot_name": assembly.name,
                "assigned_gpios": report.assigned_gpios,
            }
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def compile_robot(self, assembly_json: dict[str, Any]) -> dict[str, Any]:
        try:
            assembly = RobotAssembly.model_validate(assembly_json)
            compiled = compile_assembly(assembly)
            return {
                "ok": True,
                "robot_name": assembly.name,
                "nbody": int(compiled.model.nbody),
                "njnt": int(compiled.model.njnt),
                "nu": int(compiled.model.nu),
                "gpio_to_actuator": compiled.gpio_to_actuator,
                "gpio_to_joint": compiled.gpio_to_joint,
            }
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def configure_simulation(self, config_json: dict[str, Any]) -> dict[str, Any]:
        try:
            self.sim_config = SimulationConfig.model_validate(config_json)
            return {"ok": True, "config": self.sim_config.model_dump(mode="json")}
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def import_movement(
        self,
        pi0_defaults_json: dict[str, Any],
        profile_id: str = "pi0_spider",
    ) -> dict[str, Any]:
        try:
            docs = import_pi0_defaults_dict(pi0_defaults_json, profile_id=profile_id)
            for doc in docs:
                self.movements[f"{profile_id}:{doc.id}"] = doc
            return {
                "ok": True,
                "imported_count": len(docs),
                "movement_ids": [d.id for d in docs],
            }
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def save_movement_revision(self, movement_json: dict[str, Any]) -> dict[str, Any]:
        try:
            doc = MovementDocument.model_validate(movement_json)
            asm = self.assemblies.get(doc.profile_id)
            if asm is not None:
                validate_movement_against_assembly(doc, asm)
                asm_sha = compute_assembly_sha256(asm)
            else:
                asm_sha = ""
            doc.evidence = EvidenceState(
                contract_checked=True,
                simulation_tested=False,
                simulation_passed=False,
                physically_validated=False,
                deployed=False,
                assembly_sha256=asm_sha,
                movement_sha256=compute_movement_sha256(doc),
            )
            self.movements[f"{doc.profile_id}:{doc.id}"] = doc
            return {"ok": True, "movement": doc.model_dump(mode="json")}
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def validate_movement(self, movement_json: dict[str, Any]) -> dict[str, Any]:
        try:
            doc = MovementDocument.model_validate(movement_json)
            asm = self.assemblies.get(doc.profile_id)
            if asm is not None:
                validate_movement_against_assembly(doc, asm)
            duration_ms = doc.duration_ms
            if doc.steps:
                pi0_steps = [
                    Pi0Step(
                        moves={int(k): float(v) for k, v in s.moves.items()},
                        speed=s.speed,
                        per_servo_speeds={int(k): v for k, v in s.per_servo_speeds.items()} or None,
                    )
                    for s in doc.steps
                ]
                init_deg = {int(k): float(v) for k, v in doc.initial_pose_deg.items()}
                sched = compile_pi0_schedule(pi0_steps, init_deg, {})
                duration_ms = sched[-1].end_ms if sched else 0
            return {
                "ok": True,
                "movement_id": doc.id,
                "step_count": len(doc.steps),
                "velocity_segment_count": len(doc.velocity_segments),
                "duration_ms": duration_ms,
                "contract_checked": True,
            }
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def run_simulation(
        self,
        profile_id: str | None = None,
        movement_id: str | None = None,
        assembly_json: dict[str, Any] | None = None,
        gpio_targets_rad: dict[str, float] | None = None,
        steps: int = 250,
    ) -> dict[str, Any]:
        """Run a bounded headless MuJoCo physics simulation and record Job + Result."""
        job_id = f"job-{uuid.uuid4().hex[:10]}"
        res_id = f"res-{uuid.uuid4().hex[:10]}"
        pid = profile_id or "custom_assembly"
        supervisor = RunSupervisor(self.sim_config)
        self.jobs[job_id] = SimulationJob(
            job_id=job_id,
            profile_id=pid,
            movement_id=movement_id,
            mode="physics_run",
            status="running",
        )
        self._active_supervisors[job_id] = supervisor

        try:
            root_z: float | None = None
            if assembly_json is not None:
                assembly = RobotAssembly.model_validate(assembly_json)
            elif pid in ("pi0_spider", "pi0_humanoid"):
                bundle = load_preset_bundle(pid)
                assembly = bundle.profile.assembly
                root_z = bundle.root_z_m
            elif pid in self.assemblies:
                assembly = self.assemblies[pid]
            else:
                raise KeyError(f"Unknown profile_id: {pid!r}")

            compiled = compile_assembly(
                assembly,
                root_z_m=root_z,
                timestep_s=self.sim_config.timestep_s,
            )
            runner = HeadlessMuJoCoRunner(
                compiled.model,
                compiled.gpio_to_joint,
                compiled.gpio_to_actuator,
                compiled.part_to_body,
                gpio_to_control_mode=compiled.gpio_to_control_mode,
                fall_tilt_threshold_rad=self.sim_config.fall_tilt_threshold_rad,
                fall_min_height_m=self.sim_config.fall_min_height_m,
            )
            model_dt = float(compiled.model.opt.timestep)
            substeps_per_ctrl = max(1, int(round(self.sim_config.control_interval_s / model_dt)))

            max_tilt = 0.0
            fell_over = False
            saturated_all: set[str] = set()
            t0 = time.monotonic()
            mov_sha = ""

            if movement_id is not None:
                key = f"{pid}:{movement_id}"
                if key not in self.movements:
                    raise KeyError(f"Unknown movement '{movement_id}' for profile '{pid}'.")
                mov = self.movements[key]
                validate_movement_against_assembly(mov, assembly)
                mov_sha = compute_movement_sha256(mov)
                scheduler = TrajectoryScheduler(mov, assembly)
                runner.preview_pose(scheduler.initial_targets_rad())
                frame = runner.snapshot_frame()
                while float(runner.data.time) + 1e-9 < scheduler.duration_s:
                    if supervisor.cancelled:
                        break
                    supervisor.check_limits(float(runner.data.time))
                    ctrl = scheduler.sample_ctrl(float(runner.data.time))
                    frame = runner.step_physics(ctrl, substeps=substeps_per_ctrl)
                    supervisor.check_limits(float(frame.sim_time_s))
                    max_tilt = max(max_tilt, frame.tilt_rad)
                    fell_over = fell_over or frame.fell_over
                    saturated_all.update(frame.saturated_actuators)
            else:
                targets = {int(pin): float(val) for pin, val in (gpio_targets_rad or {}).items()}
                bounded_steps = max(1, min(int(steps), 300_000))
                requested_sim_s = bounded_steps * model_dt
                if requested_sim_s > self.sim_config.max_sim_time_s:
                    raise ResourceLimitError(
                        f"Requested simulation duration ({requested_sim_s:.3f}s) exceeds "
                        f"max_sim_time_s ({self.sim_config.max_sim_time_s:.3f}s)."
                    )
                frame = runner.snapshot_frame()
                remaining = bounded_steps
                chunk_size = max(1, min(25, substeps_per_ctrl * 5))
                while remaining > 0:
                    if supervisor.cancelled:
                        break
                    supervisor.check_limits(float(runner.data.time))
                    step_n = min(chunk_size, remaining)
                    frame = runner.step_physics(targets, substeps=step_n)
                    remaining -= step_n
                    supervisor.check_limits(float(frame.sim_time_s))
                    max_tilt = max(max_tilt, frame.tilt_rad)
                    fell_over = fell_over or frame.fell_over
                    saturated_all.update(frame.saturated_actuators)

            if supervisor.cancelled:
                self.jobs[job_id].status = "cancelled"
                return {
                    "ok": False,
                    "cancelled": True,
                    "job_id": job_id,
                    "sim_time_s": round(float(frame.sim_time_s), 4),
                }

            wall_s = max(1e-6, time.monotonic() - t0)
            sim_s = float(frame.sim_time_s)
            sim_passed, failure_reasons = evaluate_simulation_pass(
                complete=True,
                fell_over=fell_over,
                max_tilt_rad=max_tilt,
                fall_tilt_threshold_rad=self.sim_config.fall_tilt_threshold_rad,
                rmse_rad=frame.rmse_rad,
                vel_rmse_rad_s=frame.vel_rmse_rad_s,
                max_error_rad=frame.max_error_rad,
            )
            asm_sha = compute_assembly_sha256(assembly)
            result = SimulationResult(
                result_id=res_id,
                profile_id=pid,
                movement_id=movement_id,
                mujoco_version=str(mujoco.__version__),
                complete=True,
                sim_time_s=round(sim_s, 4),
                wall_time_s=round(wall_s, 4),
                real_time_factor=round(sim_s / wall_s, 2),
                fell_over=fell_over,
                simulation_passed=sim_passed,
                failure_reasons=failure_reasons,
                max_tilt_rad=round(max_tilt, 5),
                rmse_rad=round(frame.rmse_rad, 5),
                vel_rmse_rad_s=round(frame.vel_rmse_rad_s, 5),
                max_error_rad=round(frame.max_error_rad, 5),
                saturated_actuators=sorted(saturated_all),
                final_base_pos_m=[round(v, 5) for v in frame.base_pos_m],
                final_joints=list(frame.joints),
                evidence=EvidenceState(
                    contract_checked=True,
                    simulation_tested=True,
                    simulation_passed=sim_passed,
                    physically_validated=False,
                    deployed=False,
                    assembly_sha256=asm_sha,
                    movement_sha256=mov_sha,
                ),
            )
            serialized_result_bytes = len(result.model_dump_json().encode("utf-8"))
            supervisor.record_output_bytes(serialized_result_bytes)

            self.results[res_id] = result
            self.jobs[job_id] = SimulationJob(
                job_id=job_id,
                profile_id=pid,
                movement_id=movement_id,
                mode="physics_run",
                status="completed",
                result_id=res_id,
            )
            return {
                "ok": True,
                "job_id": job_id,
                "result_id": res_id,
                "sim_time_s": result.sim_time_s,
                "real_time_factor": result.real_time_factor,
                "fell_over": result.fell_over,
                "simulation_passed": result.simulation_passed,
                "failure_reasons": result.failure_reasons,
                "rmse_rad": result.rmse_rad,
                "vel_rmse_rad_s": result.vel_rmse_rad_s,
                "saturated_actuators": result.saturated_actuators,
                "root_height_m": result.final_base_pos_m[2],
            }
        except Exception as exc:
            self.jobs[job_id] = SimulationJob(
                job_id=job_id,
                profile_id=pid,
                movement_id=movement_id,
                mode="physics_run",
                status="failed",
                error=str(exc),
            )
            return {"ok": False, "isError": True, "job_id": job_id, "error": str(exc)}
        finally:
            self._active_supervisors.pop(job_id, None)

    def get_job(self, job_id: str) -> dict[str, Any]:
        job = self.jobs.get(job_id)
        if job is None:
            return {"ok": False, "isError": True, "error": f"Unknown job_id: {job_id!r}"}
        return {"ok": True, "job": job.model_dump(mode="json")}

    def cancel_job(self, job_id: str) -> dict[str, Any]:
        job = self.jobs.get(job_id)
        if job is None:
            return {"ok": False, "isError": True, "error": f"Unknown job_id: {job_id!r}"}
        if job.status in ("completed", "failed", "cancelled"):
            return {
                "ok": True,
                "already_terminal": True,
                "job": job.model_dump(mode="json"),
            }
        sup = self._active_supervisors.get(job_id)
        if sup is not None:
            sup.cancel()
        job.status = "cancelled"
        return {"ok": True, "job": job.model_dump(mode="json")}

    def get_result(self, result_id: str) -> dict[str, Any]:
        res = self.results.get(result_id)
        if res is None:
            return {"ok": False, "isError": True, "error": f"Unknown result_id: {result_id!r}"}
        return {"ok": True, "result": res.model_dump(mode="json")}

    def compare_results(self, result_id_a: str, result_id_b: str) -> dict[str, Any]:
        res_a = self.results.get(result_id_a)
        res_b = self.results.get(result_id_b)
        if res_a is None or res_b is None:
            return {"ok": False, "isError": True, "error": "One or both result_ids not found."}
        return {
            "ok": True,
            "result_id_a": result_id_a,
            "result_id_b": result_id_b,
            "delta_rmse_rad": round(res_b.rmse_rad - res_a.rmse_rad, 6),
            "delta_max_tilt_rad": round(res_b.max_tilt_rad - res_a.max_tilt_rad, 6),
            "fell_over_a": res_a.fell_over,
            "fell_over_b": res_b.fell_over,
        }

    def export_movement(
        self,
        profile_id: str,
        movement_id: str,
        confirm_360_calibrated: bool = False,
    ) -> dict[str, Any]:
        key = f"{profile_id}:{movement_id}"
        doc = self.movements.get(key)
        if doc is None:
            return {"ok": False, "isError": True, "error": f"Unknown movement {key!r}"}
        assembly = self.assemblies.get(profile_id)
        if assembly is None:
            return {"ok": False, "isError": True, "error": f"Unknown profile {profile_id!r}"}

        has_360 = bool(doc.velocity_segments) or any(
            s.servo_model == "mg90s_360" for s in assembly.servos
        )
        try:
            validate_movement_against_assembly(doc, assembly)
            if has_360 and doc.velocity_segments:
                cal_map: dict[int, ServoCalibration360] = {
                    s.gpio_pin: (s.cal_360 or ServoCalibration360())
                    for s in assembly.servos
                    if s.servo_model == "mg90s_360"
                }
                cal_pins = set(cal_map.keys())
                segs = [
                    VelocitySegment360(
                        pin_speeds_norm={int(k): float(v) for k, v in vs.pin_speeds_norm.items()},
                        duration_s=vs.duration_ms / 1000.0,
                    )
                    for vs in doc.velocity_segments
                ]
                py_code = export_pi0_360_python(
                    doc.id,
                    segs,
                    cal_pins,
                    user_confirmed=confirm_360_calibrated,
                    calibrations_360=cal_map,
                )
                return {
                    "ok": True,
                    "pi0_json": None,
                    "pi0_py": py_code,
                    "servo_calibration_json": build_pi0_360_calibration_json(cal_map),
                    "warnings": ["360-degree continuous tracks are omitted from .pi0.json."],
                }

            pi0_steps = [
                Pi0Step(
                    moves={int(k): float(v) for k, v in s.moves.items()},
                    speed=s.speed,
                    per_servo_speeds={int(k): v for k, v in s.per_servo_speeds.items()} or None,
                )
                for s in doc.steps
            ]
            init_deg = {int(k): float(v) for k, v in doc.initial_pose_deg.items()}
            speed_limits = {
                s.gpio_pin: (s.cal_180.speed_percent if s.cal_180 else 80) for s in assembly.servos
            }
            rt = "spider" if "spider" in profile_id else "humanoid"
            pi0_json, pi0_py = export_pi0_pair(
                doc.id,
                rt,  # type: ignore[arg-type]
                pi0_steps,
                init_deg,
                speed_limits,
                has_continuous_360_channels=has_360,
            )
            return {"ok": True, "pi0_json": pi0_json, "pi0_py": pi0_py, "warnings": []}
        except Exception as exc:
            return {"ok": False, "isError": True, "error": str(exc)}

    def get_device_status(self) -> dict[str, Any]:
        items = self.staging_store.list_items()
        staged_tests = [it for it in items if it.get("kind") == "physical_test"]
        staged_actions = [it for it in items if it.get("kind") == "save_action"]
        return {
            "ok": True,
            "connected": False,
            "mode": "staged_only",
            "note": "MCP tools stage physical tests for explicit human click in the local UI.",
            "staged_tests": len(staged_tests),
            "staged_actions": len(staged_actions),
        }

    def prepare_physical_test(self, profile_id: str, movement_id: str) -> dict[str, Any]:
        exp = self.export_movement(profile_id, movement_id)
        if not exp.get("ok"):
            return exp
        test_id = f"ptest-{uuid.uuid4().hex[:10]}"
        stored = self.staging_store.add_item(
            item_id=test_id,
            kind="physical_test",
            profile_id=profile_id,
            movement_id=movement_id,
            pi0_py=str(exp["pi0_py"]),
        )
        record: dict[str, object] = {
            **stored,
            "test_id": test_id,
            "requires_human_confirmation": True,
        }
        self.staged_tests[test_id] = record
        return {"ok": True, "physical_test": record}

    def get_physical_test(self, test_id: str) -> dict[str, Any]:
        stored = self.staging_store.get_item(test_id)
        if stored is not None:
            rec: dict[str, object] = {
                **stored,
                "test_id": test_id,
                "requires_human_confirmation": True,
            }
            self.staged_tests[test_id] = rec
            return {"ok": True, "physical_test": rec}
        existing = self.staged_tests.get(test_id)
        if existing is None:
            return {"ok": False, "isError": True, "error": f"Unknown test_id: {test_id!r}"}
        return {"ok": True, "physical_test": existing}

    def stop_physical_test(self, test_id: str | None = None) -> dict[str, Any]:
        if test_id:
            self.staging_store.update_status(test_id, "stopped")
            if test_id in self.staged_tests:
                self.staged_tests[test_id]["status"] = "stopped"
        return {"ok": True, "stopped": True, "test_id": test_id}

    def stage_save_action(
        self,
        action_name: str,
        profile_id: str,
        movement_id: str,
        overwrite: bool = False,
    ) -> dict[str, Any]:
        exp = self.export_movement(profile_id, movement_id)
        if not exp.get("ok"):
            return exp
        stage_id = f"stage-{uuid.uuid4().hex[:10]}"
        stored = self.staging_store.add_item(
            item_id=stage_id,
            kind="save_action",
            profile_id=profile_id,
            movement_id=movement_id,
            action_name=action_name,
            overwrite=overwrite,
            pi0_py=str(exp["pi0_py"]),
        )
        record: dict[str, object] = {
            **stored,
            "stage_id": stage_id,
        }
        self.staged_actions[stage_id] = record
        return {"ok": True, "staged_action": record}

    def send_agent_chat(self, prompt: str) -> dict[str, Any]:
        return {
            "ok": True,
            "prompt": prompt,
            "reply": f"Staged chat query for NinjaAgent: '{prompt}'.",
            "stock_pi0_note": STOCK_PI0_CHAT_NOTE,
        }
