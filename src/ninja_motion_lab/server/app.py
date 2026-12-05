"""FastAPI application implementing the locked REST + WebSocket contract."""

from __future__ import annotations

import asyncio
import base64
import json
import math
import time
import xml.etree.ElementTree as ET
from collections.abc import Awaitable, Callable
from contextlib import suppress
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse

import mujoco
from fastapi import (
    FastAPI,
    File,
    HTTPException,
    Query,
    Request,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError

from ninja_motion_lab import __version__
from ninja_motion_lab.ble.client import BleManager
from ninja_motion_lab.ble.staging_store import StagedBleStore
from ninja_motion_lab.builder.mjspec_compiler import CompiledRobot, compile_assembly
from ninja_motion_lab.builder.tree_validator import validate_assembly_tree
from ninja_motion_lab.engine.runtime import (
    HeadlessMuJoCoRunner,
    PoseFrame,
    evaluate_simulation_pass,
)
from ninja_motion_lab.engine.supervisor import ResourceLimitError, RunSupervisor
from ninja_motion_lab.engine.trajectory import TrajectoryScheduler
from ninja_motion_lab.exporters.package_io import read_nml_bundle_bytes, write_nml_bundle_bytes
from ninja_motion_lab.exporters.pi0_exporter import (
    Pi0Step,
    VelocitySegment360,
    build_pi0_360_calibration_json,
    compile_pi0_schedule,
    export_pi0_360_python,
    export_pi0_pair,
)
from ninja_motion_lab.presets import (
    build_profile_summary,
    list_builtin_presets,
    load_preset_stl_assets,
)
from ninja_motion_lab.schemas.assembly import (
    PI0_SERVO_GPIO_TO_HEADER,
    RobotAssembly,
    ServoCalibration360,
)
from ninja_motion_lab.schemas.movement import (
    EvidenceState,
    MovementDocument,
    MovementStep,
    VelocitySegment,
    compute_assembly_sha256,
    compute_movement_sha256,
    validate_movement_against_assembly,
)
from ninja_motion_lab.schemas.package import PackageManifest
from ninja_motion_lab.schemas.profile import ProfileSummary
from ninja_motion_lab.schemas.simulation import SimStatusSnapshot, SimulationConfig
from ninja_motion_lab.server.ws_stream import PoseBroadcaster

_ALLOWED_LOOPBACK_HOSTS: frozenset[str] = frozenset({"127.0.0.1", "localhost", "::1", "[::1]"})


def _is_allowed_host(host_header: str | None) -> bool:
    """Validate that the HTTP/WebSocket Host header targets loopback only (C16)."""
    if not host_header:
        return False
    raw = host_header.strip().lower()
    if raw.startswith("["):
        end_bracket = raw.find("]")
        if end_bracket < 0:
            return False
        hostname = raw[: end_bracket + 1]
    else:
        hostname = raw.split(":", 1)[0]
    return hostname in _ALLOWED_LOOPBACK_HOSTS


def _is_allowed_origin(origin_header: str | None) -> bool:
    """Validate that an Origin header (when present) belongs to a local loopback origin (C16)."""
    if not origin_header:
        return True
    parsed = urlparse(origin_header.strip())
    if parsed.scheme not in ("http", "https"):
        return False
    hostname = (parsed.hostname or "").lower()
    return hostname in ("127.0.0.1", "localhost", "::1")


class SaveMovementRequest(BaseModel):
    id: str = Field(min_length=1, max_length=96)
    label: str = Field(min_length=1, max_length=120)
    profile_id: str = Field(min_length=1, max_length=64)
    initial_pose_deg: dict[str, float] = Field(default_factory=dict)
    steps: list[MovementStep] = Field(default_factory=list)
    velocity_segments: list[VelocitySegment] = Field(default_factory=list)


class SimLoadRequest(BaseModel):
    profile_id: str
    movement_id: str | None = None


class SimPreviewRequest(BaseModel):
    gpio_targets_deg: dict[str, float] = Field(default_factory=dict)


class SimControlRequest(BaseModel):
    action: Literal["play", "pause", "step", "cancel", "reset"]
    mode: Literal["pose_preview", "physics_run"] = "physics_run"


class ExportPi0Request(BaseModel):
    profile_id: str
    movement_id: str
    confirm_360_calibrated: bool = False


class PackageExportRequest(BaseModel):
    project_name: str = Field(min_length=1, max_length=100)
    profile_id: str | None = None
    assembly: RobotAssembly | None = None
    movement_ids: list[str] | None = None
    preview_png_base64: str | None = None


class NewProjectRequest(BaseModel):
    project_name: str = Field(default="First Project", min_length=1, max_length=100)


class PhysicalValidationRequest(BaseModel):
    observer: str = Field(min_length=1, max_length=120)
    surface: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=500)


class StagedApproveRequest(BaseModel):
    user_confirmed: bool = False


class BleConnectRequest(BaseModel):
    device_id: str


class BleRunRequest(BaseModel):
    profile_id: str
    movement_id: str
    user_confirmed: bool = False


class BleMirrorRequest(BaseModel):
    moves_deg: dict[str, float] = Field(default_factory=dict)


class BleSaveActionRequest(BaseModel):
    action_name: str = Field(min_length=1, max_length=64)
    profile_id: str
    movement_id: str
    overwrite: bool = False
    user_confirmed: bool = False


class BleChatRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class WorkspaceState:
    """In-memory runtime holding active profile, compiled MuJoCo runner, movements, and BLE."""

    def __init__(self, *, state_dir: Path | None = None) -> None:
        self.project_name: str = "First Project"
        self.sim_config = SimulationConfig()
        self.broadcaster = PoseBroadcaster()
        self.ble = BleManager()
        self.staging_store = StagedBleStore(state_dir=state_dir)

        self.assemblies: dict[str, RobotAssembly] = {}
        self.root_heights: dict[str, float] = {}
        self.movements: dict[str, dict[str, MovementDocument]] = {}
        self.custom_assets: dict[str, bytes] = {}

        for bundle in list_builtin_presets():
            pid = bundle.profile.summary.id
            asm = bundle.profile.assembly
            asm_sha = compute_assembly_sha256(asm)
            self.assemblies[pid] = asm
            self.root_heights[pid] = bundle.root_z_m
            mov_map: dict[str, MovementDocument] = {}
            for m_id, doc in bundle.movements.items():
                copied = doc.model_copy(deep=True)
                copied.evidence.assembly_sha256 = asm_sha
                copied.evidence.movement_sha256 = compute_movement_sha256(copied)
                mov_map[m_id] = copied
            self.movements[pid] = mov_map

        self.active_profile_id: str = "pi0_spider"
        self.active_movement_id: str | None = "spider_walk_forward"
        self.mode: Literal["pose_preview", "physics_run"] = "pose_preview"
        self.state: Literal["idle", "running", "paused", "completed", "cancelled", "error"] = "idle"
        self.logs: list[str] = ["Pose preview · Ready to run"]
        self.wall_time_s: float = 0.0
        self._last_simulation_passed: bool = False
        self._last_failure_reasons: list[str] = []

        self.compiled: CompiledRobot
        self.runner: HeadlessMuJoCoRunner
        self.scheduler: TrajectoryScheduler | None = None
        self._play_task: asyncio.Task[None] | None = None
        self.ble.set_link_lost_callback(self._on_ble_link_lost)
        self._load_active_model(self.active_profile_id, self.active_movement_id)

    def _on_ble_link_lost(self) -> None:
        if self._play_task is not None and not self._play_task.done():
            self._play_task.cancel()
        if self.state == "running":
            self.state = "cancelled"
        self._append_log("BLE link lost · Simulation halted; verify robot state before resuming")

    def _append_log(self, msg: str) -> None:
        self.logs.append(msg)
        if len(self.logs) > 60:
            self.logs = self.logs[-60:]

    def get_profile_summary(self, profile_id: str) -> ProfileSummary:
        if profile_id not in self.assemblies:
            raise KeyError(f"Unknown profile_id: {profile_id!r}")
        asm = self.assemblies[profile_id]
        movs = list(self.movements.get(profile_id, {}).values())
        if profile_id == "pi0_spider":
            rt = "spider"
        elif profile_id == "pi0_humanoid":
            rt = "humanoid"
        else:
            rt = "custom"
        return build_profile_summary(profile_id, rt, asm, movs)

    def list_profile_summaries(self) -> list[ProfileSummary]:
        order = ["pi0_spider", "pi0_humanoid"]
        extra = [pid for pid in self.assemblies if pid not in order]
        return [self.get_profile_summary(pid) for pid in order + extra if pid in self.assemblies]

    def _get_movement(self, profile_id: str, movement_id: str | None) -> MovementDocument | None:
        if movement_id is None:
            return None
        return self.movements.get(profile_id, {}).get(movement_id)

    def _load_active_model(self, profile_id: str, movement_id: str | None) -> None:
        if profile_id not in self.assemblies:
            raise KeyError(f"Unknown profile_id: {profile_id!r}")
        assembly = self.assemblies[profile_id]
        root_z = self.root_heights.get(profile_id)
        mesh_blobs = self.custom_assets if profile_id == "custom_assembly" else None
        self.compiled = compile_assembly(
            assembly,
            mesh_blobs=mesh_blobs,
            root_z_m=root_z,
            timestep_s=self.sim_config.timestep_s,
        )
        self.runner = HeadlessMuJoCoRunner(
            self.compiled.model,
            self.compiled.gpio_to_joint,
            self.compiled.gpio_to_actuator,
            self.compiled.part_to_body,
            gpio_to_control_mode=self.compiled.gpio_to_control_mode,
            fall_tilt_threshold_rad=self.sim_config.fall_tilt_threshold_rad,
            fall_min_height_m=self.sim_config.fall_min_height_m,
        )
        self.active_profile_id = profile_id
        self.active_movement_id = movement_id
        self.wall_time_s = 0.0
        self.state = "idle"
        self._last_simulation_passed = False
        self._last_failure_reasons = []

        mov = self._get_movement(profile_id, movement_id)
        if mov is not None:
            self.scheduler = TrajectoryScheduler(mov, assembly)
            self.runner.preview_pose(self.scheduler.initial_targets_rad())
        else:
            self.scheduler = None

    def _frame_to_snapshot(self, frame: PoseFrame) -> SimStatusSnapshot:
        duration_s = self.scheduler.duration_s if self.scheduler is not None else 0.0
        progress = min(1.0, frame.sim_time_s / duration_s) if duration_s > 1e-6 else 0.0
        mov = self._get_movement(self.active_profile_id, self.active_movement_id)
        evidence = mov.evidence if mov is not None else EvidenceState(contract_checked=True)
        return SimStatusSnapshot(
            type="sim_snapshot",
            profile_id=self.active_profile_id,
            movement_id=self.active_movement_id,
            mode=self.mode,
            state=self.state,
            sim_time_s=round(frame.sim_time_s, 4),
            duration_s=round(duration_s, 4),
            wall_time_s=round(self.wall_time_s, 4),
            progress=round(progress, 4),
            base_pos_m=[round(v, 5) for v in frame.base_pos_m],
            base_quat_wxyz=[round(v, 5) for v in frame.base_quat_wxyz],
            tilt_rad=round(frame.tilt_rad, 5),
            fell_over=frame.fell_over,
            simulation_passed=self._last_simulation_passed,
            failure_reasons=list(self._last_failure_reasons),
            rmse_rad=round(frame.rmse_rad, 5),
            vel_rmse_rad_s=round(frame.vel_rmse_rad_s, 5),
            max_error_rad=round(frame.max_error_rad, 5),
            saturated_actuators=list(frame.saturated_actuators),
            joints=list(frame.joints),
            bodies=frame.bodies,
            evidence=evidence,
            logs=list(self.logs),
        )

    def current_snapshot(self) -> SimStatusSnapshot:
        return self._frame_to_snapshot(self.runner.snapshot_frame())

    async def stop_playback_task(self) -> None:
        if self._play_task is not None and not self._play_task.done():
            self._play_task.cancel()
            with suppress(asyncio.CancelledError):
                await self._play_task
        self._play_task = None

    async def start_playback(
        self, mode: Literal["pose_preview", "physics_run"]
    ) -> SimStatusSnapshot:
        await self.stop_playback_task()
        self.mode = mode
        if self.state in ("completed", "cancelled", "error"):
            self.runner.reset()
            if self.scheduler is not None:
                self.runner.preview_pose(self.scheduler.initial_targets_rad())
            self.wall_time_s = 0.0
        self._last_simulation_passed = False
        self._last_failure_reasons = []
        self.state = "running"
        self._append_log(
            f"{'Physics run' if mode == 'physics_run' else 'Pose preview'} · Running "
            f"{self.active_movement_id or self.active_profile_id}"
        )
        self._play_task = asyncio.create_task(self._playback_loop(mode))
        snap = self.current_snapshot()
        await self.broadcaster.broadcast(snap.model_dump(mode="json"))
        return snap

    async def _playback_loop(self, mode: Literal["pose_preview", "physics_run"]) -> None:
        supervisor = RunSupervisor(self.sim_config)
        t_start = time.monotonic()
        ctrl_dt = self.sim_config.control_interval_s
        model_dt = float(self.compiled.model.opt.timestep)
        substeps = max(1, int(round(ctrl_dt / model_dt)))
        run_profile_id = self.active_profile_id
        run_movement_id = self.active_movement_id
        run_scheduler = self.scheduler
        run_asm = self.assemblies.get(run_profile_id)
        run_mov = self._get_movement(run_profile_id, run_movement_id)
        run_asm_sha = compute_assembly_sha256(run_asm) if run_asm is not None else ""
        run_mov_sha = compute_movement_sha256(run_mov) if run_mov is not None else ""

        duration_s = run_scheduler.duration_s if run_scheduler is not None else 2.0
        preview_t = float(self.runner.data.time)
        last_broadcast = 0.0
        max_tilt = 0.0
        any_fell_over = False

        try:
            while self.state == "running":
                if mode == "physics_run":
                    sim_t = float(self.runner.data.time)
                    supervisor.check_limits(sim_t)
                    ctrl = (
                        run_scheduler.sample_ctrl(sim_t)
                        if run_scheduler is not None
                        else {pin: 0.0 for pin in self.compiled.gpio_to_actuator}
                    )
                    frame = self.runner.step_physics(ctrl, substeps=substeps)
                    cur_t = frame.sim_time_s
                    max_tilt = max(max_tilt, frame.tilt_rad)
                    any_fell_over = any_fell_over or frame.fell_over
                else:
                    preview_t += ctrl_dt
                    targets = (
                        run_scheduler.sample_ctrl(preview_t) if run_scheduler is not None else {}
                    )
                    self.runner.data.time = preview_t
                    frame = self.runner.preview_pose(targets)
                    cur_t = preview_t

                self.wall_time_s = time.monotonic() - t_start
                now = time.monotonic()
                if now - last_broadcast >= (1.0 / 30.0) or cur_t >= duration_s:
                    last_broadcast = now
                    snap_payload = self._frame_to_snapshot(frame).model_dump(mode="json")
                    supervisor.record_output_bytes(len(json.dumps(snap_payload).encode("utf-8")))
                    await self.broadcaster.broadcast(snap_payload)

                if cur_t >= duration_s:
                    self.state = "completed"
                    if mode == "physics_run":
                        passed, reasons = evaluate_simulation_pass(
                            complete=True,
                            fell_over=any_fell_over,
                            max_tilt_rad=max_tilt,
                            fall_tilt_threshold_rad=self.sim_config.fall_tilt_threshold_rad,
                            rmse_rad=frame.rmse_rad,
                            vel_rmse_rad_s=frame.vel_rmse_rad_s,
                            max_error_rad=frame.max_error_rad,
                        )
                        self._last_simulation_passed = passed
                        self._last_failure_reasons = reasons
                        current_mov = self._get_movement(run_profile_id, run_movement_id)
                        current_asm = self.assemblies.get(run_profile_id)
                        if (
                            current_mov is not None
                            and current_asm is not None
                            and compute_assembly_sha256(current_asm) == run_asm_sha
                            and compute_movement_sha256(current_mov) == run_mov_sha
                        ):
                            current_mov.evidence.simulation_tested = True
                            current_mov.evidence.simulation_passed = passed
                            current_mov.evidence.assembly_sha256 = run_asm_sha
                            current_mov.evidence.movement_sha256 = run_mov_sha
                        status_label = "PASSED" if passed else "FAILED"
                        self._append_log(
                            f"Completed ({status_label}) · Simulated {cur_t:.3f} s in "
                            f"{self.wall_time_s:.2f} s"
                        )
                    else:
                        self._append_log(
                            f"Completed · Simulated {cur_t:.3f} s in {self.wall_time_s:.2f} s"
                        )
                    await self.broadcaster.broadcast(
                        self.current_snapshot().model_dump(mode="json")
                    )
                    break

                await asyncio.sleep(ctrl_dt)
        except asyncio.CancelledError:
            raise
        except ResourceLimitError as exc:
            self.state = "error"
            self._append_log(f"Resource cap reached: {exc}")
            await self.broadcaster.broadcast(self.current_snapshot().model_dump(mode="json"))
        except Exception as exc:
            self.state = "error"
            self._append_log(f"Simulation error: {exc}")
            await self.broadcaster.broadcast(self.current_snapshot().model_dump(mode="json"))

    def export_movement_artifacts(
        self,
        profile_id: str,
        movement_id: str,
        confirm_360_calibrated: bool = False,
    ) -> dict[str, Any]:
        if profile_id not in self.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {profile_id!r}")
        mov = self._get_movement(profile_id, movement_id)
        if mov is None:
            raise HTTPException(status_code=404, detail=f"Unknown movement_id: {movement_id!r}")
        asm = self.assemblies[profile_id]
        try:
            validate_movement_against_assembly(mov, asm)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        has_360 = bool(mov.velocity_segments) or any(
            s.servo_model == "mg90s_360" for s in asm.servos
        )

        if has_360 and mov.velocity_segments:
            if not confirm_360_calibrated:
                return JSONResponse(  # type: ignore[return-value]
                    status_code=422,
                    content={
                        "code": "unsupported_control_mode",
                        "message": (
                            "360-degree continuous tracks cannot be exported to .pi0.json and "
                            "require confirm_360_calibrated=true for gated .pi0.py export."
                        ),
                    },
                )
            cal_map: dict[int, ServoCalibration360] = {
                s.gpio_pin: (s.cal_360 or ServoCalibration360())
                for s in asm.servos
                if s.servo_model == "mg90s_360"
            }
            cal_pins = set(cal_map.keys())
            segs = [
                VelocitySegment360(
                    pin_speeds_norm={int(k): float(v) for k, v in vs.pin_speeds_norm.items()},
                    duration_s=vs.duration_ms / 1000.0,
                )
                for vs in mov.velocity_segments
            ]
            py_code = export_pi0_360_python(
                mov.id,
                segs,
                cal_pins,
                user_confirmed=confirm_360_calibrated,
                calibrations_360=cal_map,
            )
            servo_cal_json = build_pi0_360_calibration_json(cal_map)
            return {
                "ok": True,
                "movement_id": mov.id,
                "pi0_json": None,
                "pi0_py": py_code,
                "servo_calibration_json": servo_cal_json,
                "manifest": {
                    "protocol_version": "blockly-v1",
                    "generator_version": "ninja-motion-lab-v1",
                    "control_mode": "velocity_360_gated",
                    "servo_calibration_json": servo_cal_json,
                },
                "warnings": [
                    "Native Pi0 .pi0.json is omitted for 360-degree velocity tracks; "
                    "using gated SafeExecutor .pi0.py."
                ],
            }

        if has_360:
            return JSONResponse(  # type: ignore[return-value]
                status_code=422,
                content={
                    "code": "unsupported_control_mode",
                    "message": (
                        "Native Pi0 .pi0.json packs do not support 360-degree continuous servos."
                    ),
                },
            )

        pi0_steps = [
            Pi0Step(
                moves={int(k): float(v) for k, v in s.moves.items()},
                speed=s.speed,
                per_servo_speeds={int(k): v for k, v in s.per_servo_speeds.items()} or None,
            )
            for s in mov.steps
        ]
        init_deg = {int(k): float(v) for k, v in mov.initial_pose_deg.items()}
        speed_limits = {
            s.gpio_pin: (s.cal_180.speed_percent if s.cal_180 else 80) for s in asm.servos
        }
        rt: Literal["humanoid", "spider", "tire", "custom"] = (
            "spider"
            if profile_id == "pi0_spider"
            else "humanoid"
            if profile_id == "pi0_humanoid"
            else "custom"
        )
        pi0_json, pi0_py = export_pi0_pair(
            mov.id,
            rt,
            pi0_steps,
            init_deg,
            speed_limits,
            has_continuous_360_channels=False,
        )
        return {
            "ok": True,
            "movement_id": mov.id,
            "pi0_json": pi0_json,
            "pi0_py": pi0_py,
            "manifest": {
                "protocol_version": "blockly-v1",
                "generator_version": "ninja-motion-lab-v1",
                "workspace_format": "blockly-json",
            },
            "warnings": [],
        }


def _find_frontend_dist() -> Path:
    repo_root = Path(__file__).resolve().parents[3]
    return repo_root / "frontend" / "dist"


def create_app(*, state_dir: Path | None = None) -> FastAPI:
    """Construct the FastAPI app serving REST APIs, /ws/sim, and static frontend/dist/."""
    application = FastAPI(title="Ninja Motion Lab", version=__version__)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:8765",
            "http://localhost:8765",
            "http://127.0.0.1:5173",
            "http://localhost:5173",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def loopback_host_guard(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        if not _is_allowed_host(request.headers.get("host")):
            return JSONResponse(
                status_code=403,
                content={"detail": "Forbidden Host header; loopback requests only."},
            )
        return await call_next(request)

    state = WorkspaceState(state_dir=state_dir)
    application.state.workspace = state

    @application.get("/api/health")
    async def api_health() -> dict[str, object]:
        return {
            "status": "ok",
            "version": __version__,
            "mujoco_version": str(mujoco.__version__),
            "project_name": state.project_name,
        }

    @application.post("/api/project/new")
    async def api_project_new(req: NewProjectRequest | None = None) -> dict[str, object]:
        project_name = req.project_name if req is not None else "First Project"
        await state.stop_playback_task()
        state.project_name = project_name
        state.assemblies.pop("custom_assembly", None)
        state.root_heights.pop("custom_assembly", None)
        state.movements.pop("custom_assembly", None)
        state.custom_assets.clear()
        state._load_active_model("pi0_spider", "spider_walk_forward")
        state._append_log(f"Started new project '{project_name}'")
        snap = state.current_snapshot()
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        return {
            "ok": True,
            "project_name": state.project_name,
            "profiles": [p.model_dump(mode="json") for p in state.list_profile_summaries()],
            "status": snap.model_dump(mode="json"),
        }

    @application.get("/api/presets")
    async def api_presets() -> dict[str, object]:
        allowlist = [
            {"gpio": gpio, "header": header}
            for gpio, header in sorted(PI0_SERVO_GPIO_TO_HEADER.items())
        ]
        return {
            "profiles": [p.model_dump(mode="json") for p in state.list_profile_summaries()],
            "servo_gpio_allowlist": allowlist,
        }

    @application.get("/api/presets/{profile_id}")
    async def api_preset_detail(profile_id: str) -> dict[str, object]:
        if profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {profile_id!r}")
        summary = state.get_profile_summary(profile_id)
        movs = [
            {
                "id": m.id,
                "label": m.label,
                "step_count": len(m.steps),
                "origin": m.origin,
            }
            for m in state.movements.get(profile_id, {}).values()
        ]
        return {
            "profile": summary.model_dump(mode="json"),
            "assembly": state.assemblies[profile_id].model_dump(mode="json"),
            "movements": movs,
        }

    @application.post("/api/builder/validate")
    async def api_builder_validate(assembly: RobotAssembly) -> dict[str, object]:
        report = validate_assembly_tree(assembly)
        return {
            "valid": report.valid,
            "errors": report.errors,
            "warnings": report.warnings,
            "assigned_gpios": report.assigned_gpios,
        }

    @application.post("/api/builder/compile")
    async def api_builder_compile(assembly: RobotAssembly) -> dict[str, object]:
        report = validate_assembly_tree(assembly)
        if not report.valid:
            raise HTTPException(status_code=422, detail="; ".join(report.errors))
        await state.stop_playback_task()
        state.assemblies["custom_assembly"] = assembly
        state.root_heights.pop("custom_assembly", None)
        state.movements.setdefault("custom_assembly", {})
        state._load_active_model("custom_assembly", None)
        state._append_log(f"Compiled custom assembly '{assembly.name}'")
        snap = state.current_snapshot()
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        summary = state.get_profile_summary("custom_assembly")
        return {
            "ok": True,
            "profile": summary.model_dump(mode="json"),
            "assembly": assembly.model_dump(mode="json"),
            "xml": state.compiled.xml,
            "nbody": int(state.compiled.model.nbody),
            "njnt": int(state.compiled.model.njnt),
            "nu": int(state.compiled.model.nu),
            "status": snap.model_dump(mode="json"),
        }

    @application.get("/api/movements")
    async def api_list_movements(
        profile_id: str = Query(default="pi0_spider"),
    ) -> dict[str, object]:
        if profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {profile_id!r}")
        items = [
            {
                "id": m.id,
                "label": m.label,
                "step_count": len(m.steps),
                "origin": m.origin,
                "evidence": m.evidence.model_dump(mode="json"),
            }
            for m in state.movements.get(profile_id, {}).values()
        ]
        return {"movements": items}

    @application.get("/api/movements/{movement_id}")
    async def api_get_movement(
        movement_id: str,
        profile_id: str = Query(default="pi0_spider"),
    ) -> dict[str, object]:
        mov = state._get_movement(profile_id, movement_id)
        if mov is None:
            raise HTTPException(status_code=404, detail=f"Unknown movement_id: {movement_id!r}")
        return {
            "id": mov.id,
            "label": mov.label,
            "profile_id": mov.profile_id,
            "initial_pose_deg": mov.initial_pose_deg,
            "steps": [s.model_dump(mode="json") for s in mov.steps],
            "velocity_segments": [v.model_dump(mode="json") for v in mov.velocity_segments],
            "duration_ms": mov.duration_ms,
            "evidence": mov.evidence.model_dump(mode="json"),
        }

    @application.post("/api/movements")
    async def api_save_movement(req: SaveMovementRequest) -> dict[str, object]:
        if req.profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {req.profile_id!r}")
        asm = state.assemblies[req.profile_id]
        speed_limits = {
            s.gpio_pin: (s.cal_180.speed_percent if s.cal_180 else 80) for s in asm.servos
        }
        try:
            duration_ms = 0
            if req.steps:
                pi0_steps = [
                    Pi0Step(
                        moves={int(k): float(v) for k, v in s.moves.items()},
                        speed=s.speed,
                        per_servo_speeds={int(k): v for k, v in s.per_servo_speeds.items()} or None,
                    )
                    for s in req.steps
                ]
                init_deg = {int(k): float(v) for k, v in req.initial_pose_deg.items()}
                sched = compile_pi0_schedule(pi0_steps, init_deg, speed_limits)
                duration_ms = sched[-1].end_ms if sched else 0
            if req.velocity_segments:
                duration_ms = max(duration_ms, sum(v.duration_ms for v in req.velocity_segments))

            doc = MovementDocument(
                id=req.id,
                label=req.label,
                profile_id=req.profile_id,
                origin="custom",
                initial_pose_deg=req.initial_pose_deg,
                steps=req.steps,
                velocity_segments=req.velocity_segments,
                duration_ms=duration_ms,
                evidence=EvidenceState(contract_checked=True),
            )
            validate_movement_against_assembly(doc, asm)
        except (ValidationError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        doc.evidence = EvidenceState(
            contract_checked=True,
            simulation_tested=False,
            simulation_passed=False,
            physically_validated=False,
            deployed=False,
            assembly_sha256=compute_assembly_sha256(asm),
            movement_sha256=compute_movement_sha256(doc),
        )
        state.movements.setdefault(req.profile_id, {})[doc.id] = doc

        if req.profile_id == state.active_profile_id:
            await state.stop_playback_task()
            state.active_movement_id = doc.id
            state.scheduler = TrajectoryScheduler(doc, asm)
            state.runner.reset()
            state.runner.preview_pose(state.scheduler.initial_targets_rad())
            state.wall_time_s = 0.0
            state.state = "idle"
            state._last_simulation_passed = False
            state._last_failure_reasons = []
            state._append_log(f"Saved movement '{doc.label}' and reloaded scheduler")
            snap = state.current_snapshot()
            await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        else:
            snap = state.current_snapshot()

        return {
            "id": doc.id,
            "label": doc.label,
            "profile_id": doc.profile_id,
            "initial_pose_deg": doc.initial_pose_deg,
            "steps": [s.model_dump(mode="json") for s in doc.steps],
            "velocity_segments": [v.model_dump(mode="json") for v in doc.velocity_segments],
            "duration_ms": doc.duration_ms,
            "evidence": doc.evidence.model_dump(mode="json"),
            "status": snap.model_dump(mode="json"),
        }

    @application.post("/api/movements/{movement_id}/physical-validation")
    async def api_record_physical_validation(
        movement_id: str,
        req: PhysicalValidationRequest,
        profile_id: str = Query(default="pi0_spider"),
    ) -> dict[str, object]:
        if profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {profile_id!r}")
        mov = state._get_movement(profile_id, movement_id)
        if mov is None:
            raise HTTPException(status_code=404, detail=f"Unknown movement_id: {movement_id!r}")
        asm = state.assemblies[profile_id]
        expected_asm_sha = compute_assembly_sha256(asm)
        expected_mov_sha = compute_movement_sha256(mov)
        if (
            not mov.evidence.simulation_passed
            or mov.evidence.assembly_sha256 != expected_asm_sha
            or mov.evidence.movement_sha256 != expected_mov_sha
        ):
            raise HTTPException(
                status_code=422,
                detail=(
                    "Physical validation requires a passing Physics Run for the current "
                    "assembly and movement revision."
                ),
            )
        mov.evidence.physically_validated = True
        state._append_log(
            f"Physical validation recorded for '{mov.id}' by {req.observer} on {req.surface}"
        )
        snap = state.current_snapshot()
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        return {
            "ok": True,
            "movement_id": mov.id,
            "profile_id": profile_id,
            "observer": req.observer,
            "surface": req.surface,
            "notes": req.notes,
            "evidence": mov.evidence.model_dump(mode="json"),
        }

    @application.post("/api/sim/load")
    async def api_sim_load(req: SimLoadRequest) -> dict[str, object]:
        if req.profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {req.profile_id!r}")
        if req.movement_id is not None:
            mov = state._get_movement(req.profile_id, req.movement_id)
            if mov is None:
                raise HTTPException(
                    status_code=404,
                    detail=(
                        f"Unknown movement_id: {req.movement_id!r} for profile {req.profile_id!r}"
                    ),
                )
            try:
                validate_movement_against_assembly(mov, state.assemblies[req.profile_id])
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
        await state.stop_playback_task()
        state._load_active_model(req.profile_id, req.movement_id)
        state._append_log(f"Loaded {req.profile_id} · {req.movement_id or 'default pose'}")
        snap = state.current_snapshot()
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        return snap.model_dump(mode="json")

    @application.post("/api/sim/preview")
    async def api_sim_preview(req: SimPreviewRequest) -> dict[str, object]:
        await state.stop_playback_task()
        state.mode = "pose_preview"
        state.state = "idle"
        targets_rad = {
            int(pin): math.radians(float(deg)) for pin, deg in req.gpio_targets_deg.items()
        }
        frame = state.runner.preview_pose(targets_rad)
        snap = state._frame_to_snapshot(frame)
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        return snap.model_dump(mode="json")

    @application.post("/api/sim/control")
    async def api_sim_control(req: SimControlRequest) -> dict[str, object]:
        state.mode = req.mode
        if req.action == "play":
            snap = await state.start_playback(req.mode)
            return snap.model_dump(mode="json")

        await state.stop_playback_task()
        if req.action == "pause":
            state.state = "paused"
            state._append_log("Paused")
        elif req.action == "cancel":
            state.state = "cancelled"
            state._append_log("Cancelled")
        elif req.action == "reset":
            state.runner.reset()
            if state.scheduler is not None:
                state.runner.preview_pose(state.scheduler.initial_targets_rad())
            state.wall_time_s = 0.0
            state.state = "idle"
            state._append_log("Reset to initial pose")
        elif req.action == "step":
            ctrl_dt = state.sim_config.control_interval_s
            substeps = max(1, int(round(ctrl_dt / state.sim_config.timestep_s)))
            sim_t = float(state.runner.data.time)
            if req.mode == "physics_run":
                ctrl = (
                    state.scheduler.sample_ctrl(sim_t)
                    if state.scheduler is not None
                    else {pin: 0.0 for pin in state.compiled.gpio_to_actuator}
                )
                state.runner.step_physics(ctrl, substeps=substeps)
            else:
                next_t = sim_t + ctrl_dt
                state.runner.data.time = next_t
                targets = state.scheduler.sample_ctrl(next_t) if state.scheduler is not None else {}
                state.runner.preview_pose(targets)
            state.state = "paused"

        snap = state.current_snapshot()
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        return snap.model_dump(mode="json")

    @application.get("/api/sim/status")
    async def api_sim_status() -> dict[str, object]:
        return state.current_snapshot().model_dump(mode="json")

    @application.post("/api/export/pi0")
    async def api_export_pi0(req: ExportPi0Request) -> Any:
        return state.export_movement_artifacts(
            profile_id=req.profile_id,
            movement_id=req.movement_id,
            confirm_360_calibrated=req.confirm_360_calibrated,
        )

    @application.post("/api/package/export")
    async def api_package_export(req: PackageExportRequest) -> Response:
        target_pid = req.profile_id or state.active_profile_id
        if req.profile_id is not None and req.profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {req.profile_id!r}")

        if req.profile_id in ("pi0_spider", "pi0_humanoid"):
            assembly = state.assemblies[req.profile_id]
            assets_blobs = load_preset_stl_assets(req.profile_id)
        elif req.assembly is not None and req.assembly.name.strip():
            assembly = req.assembly
            assets_blobs = dict(state.custom_assets) if target_pid == "custom_assembly" else {}
        else:
            assembly = state.assemblies[target_pid]
            if target_pid in ("pi0_spider", "pi0_humanoid"):
                assets_blobs = load_preset_stl_assets(target_pid)
            else:
                assets_blobs = dict(state.custom_assets)

        try:
            compiled = compile_assembly(
                assembly,
                mesh_blobs=assets_blobs or None,
                root_z_m=state.root_heights.get(target_pid),
                timestep_s=state.sim_config.timestep_s,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        mov_payloads: dict[str, str] = {}
        export_payloads: dict[str, str] = {}
        profile_movs = state.movements.get(target_pid, {})
        selected_ids = (
            list(req.movement_ids) if req.movement_ids is not None else list(profile_movs.keys())
        )
        speed_limits = {
            s.gpio_pin: (s.cal_180.speed_percent if s.cal_180 else 80) for s in assembly.servos
        }
        rt: Literal["humanoid", "spider", "tire", "custom"] = (
            "spider"
            if target_pid == "pi0_spider"
            else "humanoid"
            if target_pid == "pi0_humanoid"
            else "custom"
        )
        for mid in selected_ids:
            doc = profile_movs.get(mid)
            if doc is not None:
                mov_payloads[mid] = doc.model_dump_json(indent=2)
                if doc.steps and not doc.velocity_segments:
                    pi0_steps = [
                        Pi0Step(
                            moves={int(k): float(v) for k, v in s.moves.items()},
                            speed=s.speed,
                            per_servo_speeds={int(k): v for k, v in s.per_servo_speeds.items()}
                            or None,
                        )
                        for s in doc.steps
                    ]
                    p_json, p_py = export_pi0_pair(
                        doc.id,
                        rt,
                        pi0_steps,
                        {int(k): float(v) for k, v in doc.initial_pose_deg.items()},
                        speed_limits,
                    )
                    export_payloads[f"{mid}.pi0.json"] = p_json
                    export_payloads[f"{mid}.pi0.py"] = p_py

        preview_bytes: bytes | None = None
        if req.preview_png_base64:
            raw_b64 = req.preview_png_base64.split(",", 1)[-1]
            preview_bytes = base64.b64decode(raw_b64)

        zip_bytes = write_nml_bundle_bytes(
            manifest={
                "project_name": req.project_name,
                "app_version": __version__,
                "mujoco_version": str(mujoco.__version__),
            },
            robot_nml_json=assembly.model_dump_json(indent=2),
            model_xml=compiled.xml,
            movements=mov_payloads,
            exports=export_payloads,
            assets=assets_blobs or None,
            preview_png=preview_bytes,
        )
        safe_slug = "".join(c if c.isalnum() or c in "-_" else "_" for c in req.project_name)
        filename = f"{safe_slug or 'robot'}.nml.zip"
        return Response(
            content=zip_bytes,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @application.post("/api/package/import")
    async def api_package_import(file: UploadFile = File(...)) -> dict[str, object]:
        raw_bytes = await file.read()
        try:
            entries = read_nml_bundle_bytes(raw_bytes)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        # Stage and validate everything in memory before mutating WorkspaceState (C07, C14, C24).
        try:
            manifest_raw = json.loads(entries["manifest.json"].decode("utf-8"))
            manifest_obj = PackageManifest.model_validate(manifest_raw)
            assembly = RobotAssembly.model_validate_json(entries["robot.nml.json"].decode("utf-8"))
            if "model.xml" in entries:
                ET.fromstring(entries["model.xml"].decode("utf-8"))

            staged_assets: dict[str, bytes] = {}
            for path_key, blob in entries.items():
                if path_key.startswith("assets/"):
                    rel_asset = path_key.removeprefix("assets/")
                    if rel_asset:
                        staged_assets[rel_asset] = blob

            # Verify assembly compiles cleanly with restored assets.
            compile_assembly(
                assembly,
                mesh_blobs=staged_assets or None,
                root_z_m=None,
                timestep_s=state.sim_config.timestep_s,
            )

            asm_sha = compute_assembly_sha256(assembly)
            staged_movements: dict[str, MovementDocument] = {}
            for path_key, content in sorted(entries.items()):
                if path_key.startswith("movements/") and path_key.endswith(".movement.json"):
                    doc = MovementDocument.model_validate_json(content.decode("utf-8"))
                    validate_movement_against_assembly(doc, assembly)
                    doc.profile_id = "custom_assembly"
                    doc.evidence.contract_checked = True
                    doc.evidence.assembly_sha256 = asm_sha
                    doc.evidence.movement_sha256 = compute_movement_sha256(doc)
                    staged_movements[doc.id] = doc
        except (ValidationError, ValueError, ET.ParseError, UnicodeDecodeError) as exc:
            raise HTTPException(
                status_code=422, detail=f"Invalid .nml.zip contents: {exc}"
            ) from exc

        # Atomic commit after full validation succeeds.
        await state.stop_playback_task()
        project_name = manifest_obj.project_name
        state.project_name = project_name
        state.assemblies["custom_assembly"] = assembly
        state.root_heights.pop("custom_assembly", None)
        state.custom_assets = staged_assets
        state.movements["custom_assembly"] = staged_movements

        imported_movements = [doc.model_dump(mode="json") for doc in staged_movements.values()]
        first_mid = next(iter(staged_movements.keys()), None)
        state._load_active_model("custom_assembly", first_mid)
        snap = state.current_snapshot()
        await state.broadcaster.broadcast(snap.model_dump(mode="json"))
        summary = state.get_profile_summary("custom_assembly")
        return {
            "ok": True,
            "project_name": project_name,
            "manifest": manifest_raw,
            "profile": summary.model_dump(mode="json"),
            "assembly": assembly.model_dump(mode="json"),
            "movements": imported_movements,
            "status": snap.model_dump(mode="json"),
        }

    # --- Bluetooth & Offline Rehearsal Endpoints ---
    @application.get("/api/ble/status")
    async def api_ble_status() -> dict[str, object]:
        return state.ble.status_dict()

    @application.get("/api/ble/staged")
    async def api_ble_staged_list() -> dict[str, object]:
        return {"items": state.staging_store.list_items()}

    @application.post("/api/ble/staged/{item_id}/approve")
    async def api_ble_staged_approve(
        item_id: str,
        req: StagedApproveRequest,
    ) -> dict[str, object]:
        if not req.user_confirmed:
            raise HTTPException(
                status_code=403,
                detail="Human confirmation (user_confirmed=true) is required to approve.",
            )
        item = state.staging_store.get_item(item_id)
        if item is None:
            raise HTTPException(status_code=404, detail=f"Unknown staged item: {item_id!r}")
        if item.get("status") != "awaiting_human_confirmation":
            raise HTTPException(
                status_code=409,
                detail=f"Staged item '{item_id}' is already '{item.get('status')}'.",
            )

        kind = str(item.get("kind", ""))
        pid = str(item.get("profile_id", ""))
        mid = str(item.get("movement_id", ""))
        if kind == "physical_test":
            res = await api_ble_run(
                BleRunRequest(profile_id=pid, movement_id=mid, user_confirmed=True)
            )
        elif kind == "save_action":
            res = await api_ble_save_action(
                BleSaveActionRequest(
                    action_name=str(item.get("action_name") or mid),
                    profile_id=pid,
                    movement_id=mid,
                    overwrite=bool(item.get("overwrite", False)),
                    user_confirmed=True,
                )
            )
        else:
            raise HTTPException(status_code=422, detail=f"Unsupported staged kind: {kind!r}")

        updated = state.staging_store.update_status(item_id, "approved")
        return {**res, "ok": True, "item": updated, "result": res}

    @application.post("/api/ble/staged/{item_id}/reject")
    async def api_ble_staged_reject(item_id: str) -> dict[str, object]:
        updated = state.staging_store.update_status(item_id, "rejected")
        if updated is None:
            raise HTTPException(status_code=404, detail=f"Unknown staged item: {item_id!r}")
        return {"ok": True, "item": updated}

    @application.post("/api/ble/scan")
    async def api_ble_scan() -> dict[str, object]:
        devices = await state.ble.scan(timeout_s=2.5)
        return {"devices": devices, "status": state.ble.status_dict()}

    @application.post("/api/ble/connect")
    async def api_ble_connect(req: BleConnectRequest) -> dict[str, object]:
        asm = state.assemblies[state.active_profile_id]
        req_pins = {s.gpio_pin for s in asm.servos}
        try:
            return await state.ble.connect(req.device_id, required_pins=req_pins)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @application.post("/api/ble/disconnect")
    async def api_ble_disconnect() -> dict[str, object]:
        return await state.ble.disconnect()

    @application.post("/api/ble/run")
    async def api_ble_run(req: BleRunRequest) -> dict[str, object]:
        if not req.user_confirmed:
            raise HTTPException(
                status_code=403,
                detail="Human confirmation (user_confirmed=true) is required before running.",
            )
        if req.profile_id not in state.assemblies:
            raise HTTPException(status_code=404, detail=f"Unknown profile_id: {req.profile_id!r}")
        mov = state._get_movement(req.profile_id, req.movement_id)
        if mov is None:
            raise HTTPException(status_code=404, detail=f"Unknown movement_id: {req.movement_id!r}")
        asm = state.assemblies[req.profile_id]
        has_vel = bool(mov.velocity_segments)
        exported = state.export_movement_artifacts(
            req.profile_id,
            req.movement_id,
            confirm_360_calibrated=has_vel and req.user_confirmed,
        )
        if isinstance(exported, JSONResponse):
            raise HTTPException(status_code=422, detail="Movement cannot be exported for Pi0.")
        req_pins = {s.gpio_pin for s in asm.servos}
        calibrations_360: dict[int, ServoCalibration360] | None = None
        if has_vel:
            calibrations_360 = {
                s.gpio_pin: (s.cal_360 or ServoCalibration360())
                for s in asm.servos
                if s.servo_model == "mg90s_360"
            }

        async def _start_sim() -> None:
            state._load_active_model(req.profile_id, req.movement_id)
            await state.start_playback("physics_run")

        try:
            res = await state.ble.run_lockstep(
                python_code=str(exported["pi0_py"]),
                required_pins=req_pins,
                start_mujoco_playback=_start_sim,
                user_confirmed=req.user_confirmed,
                calibrations_360=calibrations_360,
            )
            if state.ble.mode == "ble" and res.get("ok") is True:
                mov.evidence.deployed = True
            return res
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except (RuntimeError, ValueError, TimeoutError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @application.post("/api/ble/mirror")
    async def api_ble_mirror(req: BleMirrorRequest) -> dict[str, object]:
        try:
            moves_int = {int(k): float(v) for k, v in req.moves_deg.items()}
        except (TypeError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=f"Invalid mirror payload: {exc}") from exc
        asm = state.assemblies[state.active_profile_id]
        try:
            return await state.ble.mirror_pose(moves_int, assembly=asm)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @application.post("/api/ble/stop")
    async def api_ble_stop() -> dict[str, object]:
        # C03: Dispatch hardware stop & cancel playback BEFORE broadcasting to WebSockets.
        ble_res = await state.ble.stop()
        await state.stop_playback_task()
        state.state = "cancelled"
        await state.broadcaster.broadcast(state.current_snapshot().model_dump(mode="json"))
        return ble_res

    @application.post("/api/ble/save-action")
    async def api_ble_save_action(req: BleSaveActionRequest) -> dict[str, object]:
        if not req.user_confirmed:
            raise HTTPException(
                status_code=403,
                detail="Human confirmation (user_confirmed=true) is required for save_action.",
            )
        exported = state.export_movement_artifacts(req.profile_id, req.movement_id, False)
        if isinstance(exported, JSONResponse):
            raise HTTPException(status_code=422, detail="Movement cannot be exported for Pi0.")
        try:
            res = await state.ble.save_action(
                action_name=req.action_name,
                python_code=str(exported["pi0_py"]),
                overwrite=req.overwrite,
                user_confirmed=req.user_confirmed,
            )
            mov = state._get_movement(req.profile_id, req.movement_id)
            if mov is not None and state.ble.mode == "ble" and res.get("acknowledged") is True:
                mov.evidence.deployed = True
            return res
        except (PermissionError, RuntimeError, TimeoutError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @application.post("/api/ble/chat")
    async def api_ble_chat(req: BleChatRequest) -> dict[str, object]:
        try:
            return await state.ble.chat(req.text)
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @application.websocket("/ws/sim")
    async def ws_sim_endpoint(websocket: WebSocket) -> None:
        # C16: Validate Host and Origin BEFORE accepting the WebSocket upgrade.
        if not _is_allowed_host(websocket.headers.get("host")) or not _is_allowed_origin(
            websocket.headers.get("origin")
        ):
            await websocket.close(code=1008)
            return
        await state.broadcaster.connect(websocket)
        try:
            await websocket.send_json(state.current_snapshot().model_dump(mode="json"))
            while True:
                await websocket.receive_text()
        except WebSocketDisconnect:
            state.broadcaster.disconnect(websocket)
        except Exception:
            state.broadcaster.disconnect(websocket)

    # --- Static Frontend Bundle Serving (frontend/dist/) ---
    dist_dir = _find_frontend_dist()
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            application.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
        icons_dir = dist_dir / "icons"
        if icons_dir.exists():
            application.mount("/icons", StaticFiles(directory=str(icons_dir)), name="icons")

        @application.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str) -> Response:
            candidate = (dist_dir / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and str(candidate).startswith(str(dist_dir.resolve()))
            ):
                return FileResponse(candidate)
            return HTMLResponse((dist_dir / "index.html").read_text(encoding="utf-8"))
    else:

        @application.get("/", include_in_schema=False)
        async def fallback_index() -> HTMLResponse:
            return HTMLResponse(
                "<!doctype html><html><body style='font-family:sans-serif;background:#0c121e;"
                "color:#e2e8f0;padding:2rem'><h1>Ninja Motion Lab API Ready</h1>"
                "<p>Frontend static bundle (<code>frontend/dist/</code>) is not built yet. "
                "REST API is live at <a style='color:#60a5fa' href='/api/health'>/api/health</a> "
                "and <a style='color:#60a5fa' href='/api/presets'>/api/presets</a>.</p>"
                "</body></html>"
            )

    return application


app = create_app()
