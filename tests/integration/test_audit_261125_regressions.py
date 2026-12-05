"""Comprehensive regression suite covering all 2026-11-25 audit backend findings."""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import math
import zipfile
from pathlib import Path
from typing import Any

import mujoco
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from ninja_motion_lab.ble.client import BleManager
from ninja_motion_lab.builder.mjspec_compiler import compile_assembly
from ninja_motion_lab.engine.runtime import HeadlessMuJoCoRunner
from ninja_motion_lab.engine.trajectory import TrajectoryScheduler
from ninja_motion_lab.exporters.package_io import (
    MAX_ARCHIVE_ENTRIES,
    read_nml_bundle_bytes,
    write_nml_bundle_bytes,
)
from ninja_motion_lab.exporters.pi0_exporter import VelocitySegment360, export_pi0_360_python
from ninja_motion_lab.mcp_server.tools import LabToolContext
from ninja_motion_lab.presets import load_preset_bundle
from ninja_motion_lab.schemas.assembly import (
    PrimitiveNode,
    RobotAssembly,
    ServoCalibration180,
    ServoCalibration360,
    ServoModuleNode,
)
from ninja_motion_lab.server.app import create_app
from ninja_motion_lab.server.ws_stream import PoseBroadcaster


def _make_hybrid_assembly(
    name: str = "HybridTestBot",
    *,
    cal_180_max: float = 60.0,
    stop_pulse_us: int = 1520,
    spin_polarity: int = -1,
) -> RobotAssembly:
    return RobotAssembly(
        name=name,
        floating_base=True,
        primitives=[
            PrimitiveNode(
                id="base_box",
                kind="box",
                pos_m=(0.0, 0.0, 0.0),
                size_m=(0.03, 0.03, 0.015),
                mass_kg=0.05,
            )
        ],
        servos=[
            ServoModuleNode(
                id="servo_pos",
                joint_name="arm_pos",
                servo_model="mg90s_180",
                gpio_pin=20,
                parent_id="base_box",
                pos_m=(0.0, 0.0, 0.02),
                cal_180=ServoCalibration180(
                    angle_min_deg=-45.0,
                    angle_center_deg=0.0,
                    angle_max_deg=cal_180_max,
                ),
            ),
            ServoModuleNode(
                id="servo_vel",
                joint_name="wheel_vel",
                servo_model="mg90s_360",
                gpio_pin=21,
                parent_id="base_box",
                pos_m=(0.0, 0.035, 0.0),
                cal_360=ServoCalibration360(
                    stop_pulse_us=stop_pulse_us,
                    pulse_min_us=500,
                    pulse_max_us=2500,
                    max_rad_s=10.0,
                    spin_polarity=-1 if spin_polarity < 0 else 1,
                ),
            ),
        ],
    )


def _client(state_dir: Path | None = None) -> tuple[Any, TestClient]:
    app = create_app(state_dir=state_dir)
    return app, TestClient(app, base_url="http://127.0.0.1:8765")


# ---------------------------------------------------------------------------
# D01 & D03 — Passing run criteria, low-profile fall detection, physical-validation
# ---------------------------------------------------------------------------


def test_d01_low_profile_upright_robot_not_falsely_flagged_fell_over() -> None:
    asm = RobotAssembly(
        name="LowProfileBox",
        floating_base=True,
        primitives=[
            PrimitiveNode(
                id="flat_base",
                kind="box",
                pos_m=(0.0, 0.0, 0.0),
                size_m=(0.05, 0.05, 0.015),
                mass_kg=0.08,
            )
        ],
        servos=[],
    )
    compiled = compile_assembly(asm, root_z_m=0.020)
    runner = HeadlessMuJoCoRunner(
        compiled.model,
        compiled.gpio_to_joint,
        compiled.gpio_to_actuator,
        compiled.part_to_body,
        gpio_to_control_mode=compiled.gpio_to_control_mode,
    )
    frame = runner.step_physics({}, substeps=150)
    assert frame.tilt_rad < 0.2
    assert frame.fell_over is False


def test_d01_d03_physical_validation_requires_simulation_passed_and_mock_never_deploys(
    tmp_path: Path,
) -> None:
    app, client = _client(tmp_path)
    state = app.state.workspace

    # Before simulation_passed is True, physical-validation must be rejected with 422.
    resp = client.post(
        "/api/movements/spider_walk_forward/physical-validation?profile_id=pi0_spider",
        json={"observer": "Alice", "surface": "Desk mat", "notes": "First check"},
    )
    assert resp.status_code == 422

    # Mark simulation_passed=True for current hashes -> now succeeds.
    mov = state.movements["pi0_spider"]["spider_walk_forward"]
    mov.evidence.simulation_tested = True
    mov.evidence.simulation_passed = True
    resp_ok = client.post(
        "/api/movements/spider_walk_forward/physical-validation?profile_id=pi0_spider",
        json={"observer": "Alice", "surface": "Desk mat", "notes": "Stable"},
    )
    assert resp_ok.status_code == 200
    assert resp_ok.json()["evidence"]["physically_validated"] is True
    assert resp_ok.json()["evidence"]["deployed"] is False

    # Export and mock BLE run/save must NEVER set deployed=True.
    exp = client.post(
        "/api/export/pi0",
        json={"profile_id": "pi0_spider", "movement_id": "spider_walk_forward"},
    )
    assert exp.status_code == 200
    assert mov.evidence.deployed is False

    client.post("/api/ble/connect", json={"device_id": "mock-pi0"})
    client.post(
        "/api/ble/run",
        json={
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "user_confirmed": True,
        },
    )
    client.post(
        "/api/ble/save-action",
        json={
            "action_name": "mock_walk",
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "overwrite": True,
            "user_confirmed": True,
        },
    )
    assert mov.evidence.deployed is False


# ---------------------------------------------------------------------------
# D02 — Shared MCP-to-UI staged BLE file bridge
# ---------------------------------------------------------------------------


def test_d02_mcp_staging_shared_with_fastapi_ui(tmp_path: Path) -> None:
    mcp_ctx = LabToolContext(state_dir=tmp_path)
    staged_test = mcp_ctx.prepare_physical_test("pi0_spider", "spider_walk_forward")
    assert staged_test["ok"] is True
    test_id = str(staged_test["physical_test"]["test_id"])

    staged_save = mcp_ctx.stage_save_action("walk_cmd", "pi0_spider", "spider_walk_forward", True)
    assert staged_save["ok"] is True
    stage_id = str(staged_save["staged_action"]["stage_id"])

    _app, client = _client(tmp_path)
    listing = client.get("/api/ble/staged").json()
    ids = {item["id"] for item in listing["items"]}
    assert test_id in ids
    assert stage_id in ids

    # Rejecting staged save_action updates shared store.
    rej = client.post(f"/api/ble/staged/{stage_id}/reject")
    assert rej.status_code == 200
    assert rej.json()["item"]["status"] == "rejected"

    # Approving physical_test requires user_confirmed=True and executes against connected mock.
    unconfirmed = client.post(
        f"/api/ble/staged/{test_id}/approve",
        json={"user_confirmed": False},
    )
    assert unconfirmed.status_code == 403

    client.post("/api/ble/connect", json={"device_id": "mock-pi0"})
    approved = client.post(
        f"/api/ble/staged/{test_id}/approve",
        json={"user_confirmed": True},
    )
    assert approved.status_code == 200
    assert approved.json()["item"]["status"] == "approved"
    assert mcp_ctx.get_physical_test(test_id)["physical_test"]["status"] == "approved"


# ---------------------------------------------------------------------------
# C01 — Saving active movement reloads scheduler & returns status
# ---------------------------------------------------------------------------


def test_c01_save_active_movement_reloads_scheduler_and_resets_evidence(tmp_path: Path) -> None:
    app, client = _client(tmp_path)
    state = app.state.workspace
    old_scheduler = state.scheduler
    assert old_scheduler is not None

    resp = client.post(
        "/api/movements",
        json={
            "id": "spider_walk_forward",
            "label": "Edited Spider Walk",
            "profile_id": "pi0_spider",
            "initial_pose_deg": {"20": 0.0},
            "steps": [{"moves": {"20": 90.0}, "speed": "S", "per_servo_speeds": {}}],
            "velocity_segments": [],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "status" in body
    assert state.scheduler is not old_scheduler
    assert state.scheduler is not None
    assert state.scheduler.movement is state.movements["pi0_spider"]["spider_walk_forward"]
    assert abs(body["status"]["duration_s"] - 0.375) < 0.01
    assert body["evidence"]["simulation_tested"] is False
    assert body["evidence"]["simulation_passed"] is False
    assert len(body["evidence"]["assembly_sha256"]) == 64
    assert len(body["evidence"]["movement_sha256"]) == 64


# ---------------------------------------------------------------------------
# C03 — Emergency stop dispatches BLE stop BEFORE WS broadcast & evicts slow WS
# ---------------------------------------------------------------------------


def test_c03_ble_stop_dispatches_before_broadcast_and_evicts_stalled_ws() -> None:
    async def _run() -> None:
        app = create_app()
        state = app.state.workspace
        events: list[str] = []
        block_broadcast = asyncio.Event()

        async def fake_ble_stop() -> dict[str, object]:
            events.append("ble_stop")
            return {"ok": True, "execution_status": "stopped"}

        async def slow_broadcast(_payload: dict[str, Any]) -> None:
            events.append("broadcast_start")
            await block_broadcast.wait()
            events.append("broadcast_done")

        state.ble.stop = fake_ble_stop  # type: ignore[method-assign]
        state.broadcaster.broadcast = slow_broadcast  # type: ignore[method-assign]

        # Invoke stop route handler directly via ASGI transport to assert ordering.
        stop_route = next(r for r in app.routes if getattr(r, "path", None) == "/api/ble/stop")
        task = asyncio.create_task(stop_route.endpoint())  # type: ignore[attr-defined]
        await asyncio.sleep(0.02)
        assert events == ["ble_stop", "broadcast_start"]
        block_broadcast.set()
        await task
        assert events == ["ble_stop", "broadcast_start", "broadcast_done"]

        # Verify PoseBroadcaster evicts stalled WebSocket client after timeout.
        broadcaster = PoseBroadcaster(send_timeout_s=0.05)

        class StalledWS:
            def __init__(self) -> None:
                self.closed = False

            async def accept(self) -> None:
                pass

            async def send_json(self, _data: Any) -> None:
                await asyncio.sleep(5.0)

            async def close(self, code: int = 1000) -> None:
                self.closed = True

        stalled = StalledWS()
        await broadcaster.connect(stalled)  # type: ignore[arg-type]
        assert broadcaster.client_count == 1
        await broadcaster.broadcast({"type": "sim_snapshot"})
        assert broadcaster.client_count == 0
        assert stalled.closed is True

    asyncio.run(_run())


# ---------------------------------------------------------------------------
# C04 — Live pose mirror enforces GPIO, calibration, servo mode & pin_check
# ---------------------------------------------------------------------------


def test_c04_mirror_pose_validation_blocks_unsafe_commands(tmp_path: Path) -> None:
    _app, client = _client(tmp_path)
    asm = _make_hybrid_assembly(cal_180_max=60.0)
    assert client.post("/api/builder/compile", json=asm.model_dump(mode="json")).status_code == 200
    client.post("/api/ble/connect", json={"device_id": "mock-pi0"})

    # Pin outside 20..27 -> 422
    assert client.post("/api/ble/mirror", json={"moves_deg": {"1": 10.0}}).status_code == 422
    # Out-of-calibration angle (> 60 deg) -> 422
    assert client.post("/api/ble/mirror", json={"moves_deg": {"20": 75.0}}).status_code == 422
    # Continuous 360° servo pin (GPIO 21) -> 422
    assert client.post("/api/ble/mirror", json={"moves_deg": {"21": 10.0}}).status_code == 422
    # Unassigned GPIO pin (GPIO 22) -> 422
    assert client.post("/api/ble/mirror", json={"moves_deg": {"22": 10.0}}).status_code == 422
    # Valid positional pin within calibration -> 200
    ok = client.post("/api/ble/mirror", json={"moves_deg": {"20": 30.0}})
    assert ok.status_code == 200


# ---------------------------------------------------------------------------
# C05 & C06 — Correlated BLE waiters registered BEFORE send + save_action ACK
# ---------------------------------------------------------------------------


def test_c05_c06_ble_waiters_registered_before_send_and_save_ack_required() -> None:
    async def _run() -> None:
        mgr = BleManager()
        mgr.mode = "ble"
        mgr.connected = True
        mgr.robot_info = {
            "hardware_configuration": {
                "servos": {"gpio_pins": [20], "calibration": {"center_pulse": 1500}}
            }
        }

        # 1. Immediate synchronous response inside send_command must NOT be missed (C06).
        async def immediate_started_send(payload: dict[str, object]) -> None:
            if payload.get("type") == "execute":
                req_id = str(payload["request_id"])
                raw = json.dumps(
                    {"type": "execution_status", "status": "started", "request_id": req_id}
                ).encode("utf-8")
                mgr._on_notify(None, bytearray(raw))

        mgr.send_command = immediate_started_send  # type: ignore[method-assign]
        played = False

        async def _play() -> None:
            nonlocal played
            played = True

        res = await mgr.run_lockstep("pass", {20}, _play, user_confirmed=True)
        assert res["ok"] is True
        assert played is True

        # 2. Immediate chat_response inside send_command must NOT be missed (C06).
        async def immediate_chat_send(payload: dict[str, object]) -> None:
            req_id = str(payload["request_id"])
            raw = json.dumps(
                {"type": "chat_response", "request_id": req_id, "response": "Fast reply"}
            ).encode("utf-8")
            mgr._on_notify(None, bytearray(raw))

        mgr.send_command = immediate_chat_send  # type: ignore[method-assign]
        chat = await mgr.chat("hi")
        assert chat["reply"] == "Fast reply"

        # 3. save_action without ACK times out (C05).
        async def silent_send(_payload: dict[str, object]) -> None:
            return None

        mgr.send_command = silent_send  # type: ignore[method-assign]
        with pytest.raises(TimeoutError):
            await mgr.save_action("act1", "pass", user_confirmed=True, ack_timeout_s=0.05)

        # 4. save_action rejected by Pi0 raises RuntimeError (C05).
        async def reject_save_send(payload: dict[str, object]) -> None:
            req_id = str(payload["request_id"])
            raw = json.dumps(
                {
                    "type": "action_save_status",
                    "request_id": req_id,
                    "status": "rejected",
                    "error": "Already exists",
                }
            ).encode("utf-8")
            mgr._on_notify(None, bytearray(raw))

        mgr.send_command = reject_save_send  # type: ignore[method-assign]
        with pytest.raises(RuntimeError, match="Already exists"):
            await mgr.save_action("act1", "pass", user_confirmed=True, ack_timeout_s=0.5)

        # 5. save_action acknowledged succeeds (C05).
        async def ok_save_send(payload: dict[str, object]) -> None:
            req_id = str(payload["request_id"])
            raw = json.dumps(
                {"type": "action_save_status", "request_id": req_id, "status": "saved"}
            ).encode("utf-8")
            mgr._on_notify(None, bytearray(raw))

        mgr.send_command = ok_save_send  # type: ignore[method-assign]
        saved = await mgr.save_action("act1", "pass", user_confirmed=True, ack_timeout_s=0.5)
        assert saved["acknowledged"] is True

    asyncio.run(_run())


# ---------------------------------------------------------------------------
# C07, C08, C09, C14, C23, C24 — Project lifecycle, atomic import, preset export, zip limits
# ---------------------------------------------------------------------------


def test_c07_c08_c09_c14_c23_c24_project_lifecycle_and_archive_integrity(tmp_path: Path) -> None:
    app, client = _client(tmp_path)
    asm = _make_hybrid_assembly("ProjectA")
    compiled = compile_assembly(asm)

    # Build bundle A with 1 movement and 1 asset.
    mov_a = json.dumps(
        {
            "id": "fromA",
            "label": "From A",
            "profile_id": "custom_assembly",
            "initial_pose_deg": {"20": 0.0},
            "steps": [{"moves": {"20": 20.0}, "speed": "M", "per_servo_speeds": {}}],
            "velocity_segments": [],
        }
    )
    bundle_a = write_nml_bundle_bytes(
        manifest={"project_name": "ProjA"},
        robot_nml_json=asm.model_dump_json(),
        model_xml=compiled.xml,
        movements={"fromA": mov_a},
        assets={"custom_mesh.txt": b"mesh-bytes"},
    )
    imp_a = client.post(
        "/api/package/import",
        files={"file": ("a.nml.zip", bundle_a, "application/zip")},
    )
    assert imp_a.status_code == 200
    body_a = imp_a.json()
    assert body_a["profile"]["id"] == "custom_assembly"
    assert "status" in body_a
    assert app.state.workspace.custom_assets.get("custom_mesh.txt") == b"mesh-bytes"

    # Bundle B with NO movements must replace (not merge!) custom movements (C07).
    bundle_b = write_nml_bundle_bytes(
        manifest={"project_name": "ProjB"},
        robot_nml_json=asm.model_dump_json(),
        model_xml=compiled.xml,
        movements={},
    )
    imp_b = client.post(
        "/api/package/import",
        files={"file": ("b.nml.zip", bundle_b, "application/zip")},
    )
    assert imp_b.status_code == 200
    movs_after_b = client.get("/api/movements?profile_id=custom_assembly").json()["movements"]
    assert movs_after_b == []

    # Malformed movement in POST /api/movements returns 422, never 500 (C14).
    bad_mov = client.post(
        "/api/movements",
        json={"id": "empty_mov", "label": "Empty", "profile_id": "pi0_spider"},
    )
    assert bad_mov.status_code == 422

    # Archive with unchecked extra file or empty manifest fails checksum coverage (C23).
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", json.dumps({"project_name": "Bad", "sha256": {}}))
        zf.writestr("robot.nml.json", asm.model_dump_json())
    with pytest.raises(ValueError, match="non-empty sha256"):
        read_nml_bundle_bytes(buf.getvalue())

    # Archive with extra undeclared file fails bidirectional SHA-256 check (C23).
    buf2 = io.BytesIO()
    robot_bytes = asm.model_dump_json().encode("utf-8")
    with zipfile.ZipFile(buf2, "w") as zf:
        zf.writestr(
            "manifest.json",
            json.dumps(
                {
                    "project_name": "ExtraFile",
                    "sha256": {"robot.nml.json": hashlib.sha256(robot_bytes).hexdigest()},
                }
            ),
        )
        zf.writestr("robot.nml.json", robot_bytes)
        zf.writestr("sneaky.txt", b"unchecked")
    with pytest.raises(ValueError, match="unchecked member"):
        read_nml_bundle_bytes(buf2.getvalue())

    # Archive exceeding MAX_ARCHIVE_ENTRIES fails (C23).
    buf3 = io.BytesIO()
    with zipfile.ZipFile(buf3, "w") as zf:
        for i in range(MAX_ARCHIVE_ENTRIES + 2):
            zf.writestr(f"f_{i}.txt", b"x")
    with pytest.raises(ValueError, match="entry count"):
        read_nml_bundle_bytes(buf3.getvalue())

    # Export active preset with null assembly exports preset + STL assets + builtin movements (C09).
    preset_zip = client.post(
        "/api/package/export",
        json={"project_name": "SpiderPresetExport", "profile_id": "pi0_spider"},
    )
    assert preset_zip.status_code == 200
    exported_entries = read_nml_bundle_bytes(preset_zip.content)
    assert any(k.startswith("assets/") and k.endswith(".stl") for k in exported_entries)
    assert any(k.startswith("movements/") for k in exported_entries)

    # POST /api/project/new clears custom assembly and resets to pi0_spider (C07).
    new_proj = client.post("/api/project/new", json={"project_name": "Clean Slate"})
    assert new_proj.status_code == 200
    assert new_proj.json()["project_name"] == "Clean Slate"
    assert all(p["id"] != "custom_assembly" for p in new_proj.json()["profiles"])


# ---------------------------------------------------------------------------
# C11, C12, C19, C22 — Timestep honored, target-only caps, output budget, cancel_job
# ---------------------------------------------------------------------------


def test_c11_c12_c19_c22_mcp_timestep_caps_output_budget_and_cancel(tmp_path: Path) -> None:
    ctx = LabToolContext(state_dir=tmp_path)

    # C11: Custom timestep_s=0.01 must be compiled into MuJoCo and run full movement duration.
    ctx.configure_simulation({"timestep_s": 0.01, "control_interval_s": 0.01})
    run_res = ctx.run_simulation(profile_id="pi0_spider", movement_id="spider_walk_forward")
    assert run_res["ok"] is True
    assert run_res["sim_time_s"] >= 0.40

    # C22: cancel_job must NOT overwrite completed terminal status.
    cancel_completed = ctx.cancel_job(str(run_res["job_id"]))
    assert cancel_completed["already_terminal"] is True
    assert cancel_completed["job"]["status"] == "completed"

    # C12: Target-only run exceeding max_sim_time_s must fail with ResourceLimitError.
    ctx.configure_simulation({"timestep_s": 0.002, "max_sim_time_s": 0.11})
    over_cap = ctx.run_simulation(profile_id="pi0_spider", steps=1000)
    assert over_cap["ok"] is False
    assert "max_sim_time_s" in str(over_cap["error"])

    # C19: max_output_bytes must reject results exceeding configured budget.
    ctx.configure_simulation(
        {"timestep_s": 0.002, "max_sim_time_s": 10.0, "max_output_bytes": 1025}
    )
    over_bytes = ctx.run_simulation(profile_id="pi0_spider", movement_id="spider_walk_forward")
    assert over_bytes["ok"] is False
    assert "output budget" in str(over_bytes["error"]).lower()


# ---------------------------------------------------------------------------
# C16 — Loopback Host guard and WebSocket Origin check before accept()
# ---------------------------------------------------------------------------


def test_c16_rejects_untrusted_host_and_cross_origin_websocket(tmp_path: Path) -> None:
    app = create_app(state_dir=tmp_path)
    evil_client = TestClient(app, base_url="http://attacker.example:8765")
    resp = evil_client.get("/api/health")
    assert resp.status_code == 403

    local_client = TestClient(app, base_url="http://127.0.0.1:8765")
    assert local_client.get("/api/health").status_code == 200

    # Valid loopback Host + Origin succeeds on /ws/sim
    with local_client.websocket_connect(
        "/ws/sim",
        headers={"Host": "127.0.0.1:8765", "Origin": "http://127.0.0.1:8765"},
    ) as ws_ok:
        snap = ws_ok.receive_json()
        assert snap["type"] == "sim_snapshot"

    # Untrusted Origin rejected before accept() even on valid loopback Host
    with (
        pytest.raises(WebSocketDisconnect),
        local_client.websocket_connect(
            "/ws/sim",
            headers={"Host": "127.0.0.1:8765", "Origin": "https://attacker.example"},
        ) as ws,
    ):
        ws.receive_json()

    # Untrusted Host rejected before accept()
    with (
        pytest.raises(WebSocketDisconnect),
        local_client.websocket_connect(
            "/ws/sim",
            headers={"Host": "attacker.example:8765"},
        ) as ws_host,
    ):
        ws_host.receive_json()


# ---------------------------------------------------------------------------
# C17 & C21 — Assembly-aware movement validation & 404 on unknown sim/load
# ---------------------------------------------------------------------------


def test_c17_c21_assembly_movement_validation_and_404_sim_load(tmp_path: Path) -> None:
    _app, client = _client(tmp_path)
    asm = _make_hybrid_assembly(cal_180_max=60.0)
    assert client.post("/api/builder/compile", json=asm.model_dump(mode="json")).status_code == 200

    # Unassigned GPIO 22 -> 422
    r1 = client.post(
        "/api/movements",
        json={
            "id": "bad_pin",
            "label": "Bad Pin",
            "profile_id": "custom_assembly",
            "steps": [{"moves": {"22": 20.0}, "speed": "M", "per_servo_speeds": {}}],
        },
    )
    assert r1.status_code == 422

    # Positional step targeting 360° servo (GPIO 21) -> 422
    r2 = client.post(
        "/api/movements",
        json={
            "id": "wrong_mode",
            "label": "Wrong Mode",
            "profile_id": "custom_assembly",
            "steps": [{"moves": {"21": 20.0}, "speed": "M", "per_servo_speeds": {}}],
        },
    )
    assert r2.status_code == 422

    # Angle exceeding cal_180 max (60 deg) -> 422
    r3 = client.post(
        "/api/movements",
        json={
            "id": "over_cal",
            "label": "Over Cal",
            "profile_id": "custom_assembly",
            "steps": [{"moves": {"20": 75.0}, "speed": "M", "per_servo_speeds": {}}],
        },
    )
    assert r3.status_code == 422

    # C21: Unknown movement_id in /api/sim/load returns 404 without corrupting active state.
    before = client.get("/api/sim/status").json()
    bad_load = client.post(
        "/api/sim/load",
        json={"profile_id": "pi0_spider", "movement_id": "does_not_exist"},
    )
    assert bad_load.status_code == 404
    after = client.get("/api/sim/status").json()
    assert after["profile_id"] == before["profile_id"]
    assert after["movement_id"] == before["movement_id"]


# ---------------------------------------------------------------------------
# C18 — Continuous 360° telemetry separates qvel velocity from qpos angle
# ---------------------------------------------------------------------------


def test_c18_continuous_360_telemetry_uses_qvel_and_vel_rmse() -> None:
    asm = _make_hybrid_assembly()
    compiled = compile_assembly(asm)
    runner = HeadlessMuJoCoRunner(
        compiled.model,
        compiled.gpio_to_joint,
        compiled.gpio_to_actuator,
        compiled.part_to_body,
        gpio_to_control_mode=compiled.gpio_to_control_mode,
    )
    frame = runner.step_physics({20: 0.0, 21: 5.0}, substeps=25)
    by_pin = {j.gpio: j for j in frame.joints}
    assert by_pin[20].control_mode == "position"
    assert by_pin[21].control_mode == "velocity"
    assert by_pin[21].target_rad == 0.0
    assert abs(by_pin[21].target_vel_rad_s - 5.0) < 1e-4
    assert by_pin[21].observed_vel_rad_s > 0.5
    assert frame.vel_rmse_rad_s == pytest.approx(abs(5.0 - by_pin[21].observed_vel_rad_s), abs=1e-3)
    # Positional RMSE must NOT be polluted by 5.0 rad/s velocity command.
    assert frame.rmse_rad < 0.5


# ---------------------------------------------------------------------------
# C20 — BLE link loss transitions to unknown_link_lost & halts playback
# ---------------------------------------------------------------------------


def test_c20_ble_link_loss_sets_unknown_link_lost_and_cancels_waiters() -> None:
    async def _run() -> None:
        mgr = BleManager()
        mgr.mode = "ble"
        mgr.connected = True
        mgr.execution_status = "running"

        halted = False

        def _on_lost() -> None:
            nonlocal halted
            halted = True

        mgr.set_link_lost_callback(_on_lost)

        class FakeDeadClient:
            is_connected = False

        mgr._client = FakeDeadClient()
        status = mgr.status_dict()
        assert status["connected"] is False
        assert status["execution_status"] == "unknown_link_lost"
        assert status["pin_check"]["compatible"] is False  # type: ignore[index]
        assert halted is True

    asyncio.run(_run())


# ---------------------------------------------------------------------------
# C25 — 360° export consumes ServoCalibration360 & BLE verifies center_pulse
# ---------------------------------------------------------------------------


def test_c25_360_export_uses_calibration_and_ble_verifies_center_pulse(tmp_path: Path) -> None:
    cal = ServoCalibration360(
        stop_pulse_us=1520,
        pulse_min_us=500,
        pulse_max_us=2500,
        max_rad_s=10.0,
        spin_polarity=-1,
    )
    py_code = export_pi0_360_python(
        "spin_test",
        [VelocitySegment360(pin_speeds_norm={21: 0.5}, duration_s=0.5)],
        {21},
        user_confirmed=True,
        calibrations_360={21: cal},
    )
    # Polarity -1 flips +0.5 * 90 = +45 -> -45.0
    assert "{21: -45.0}" in py_code
    assert "stop_pulse_us=1520" in py_code

    # REST export includes companion servo_calibration_json with center_pulse == stop_pulse_us.
    app, client = _client(tmp_path)
    asm = _make_hybrid_assembly(stop_pulse_us=1520, spin_polarity=-1)
    assert client.post("/api/builder/compile", json=asm.model_dump(mode="json")).status_code == 200
    assert (
        client.post(
            "/api/movements",
            json={
                "id": "spin_vel",
                "label": "Spin Vel",
                "profile_id": "custom_assembly",
                "velocity_segments": [{"pin_speeds_norm": {"21": 0.5}, "duration_ms": 400}],
            },
        ).status_code
        == 200
    )
    exp = client.post(
        "/api/export/pi0",
        json={
            "profile_id": "custom_assembly",
            "movement_id": "spin_vel",
            "confirm_360_calibrated": True,
        },
    ).json()
    assert exp["ok"] is True
    cal_payload = json.loads(exp["servo_calibration_json"])
    assert cal_payload["servos"]["21"]["center_pulse"] == 1520

    # Live BLE run blocks when robot_info center_pulse (1500) != stop_pulse_us (1520).
    client.post("/api/ble/connect", json={"device_id": "mock-pi0"})
    app.state.workspace.ble.robot_info["hardware_configuration"]["servos"]["calibration"][
        "center_pulse"
    ] = 1500
    blocked = client.post(
        "/api/ble/run",
        json={"profile_id": "custom_assembly", "movement_id": "spin_vel", "user_confirmed": True},
    )
    assert blocked.status_code == 400
    assert "calibration mismatch" in blocked.json()["detail"].lower()


# ---------------------------------------------------------------------------
# Physics Fix — Radian jnt_range, MG90S dynamics, & floor-resting spawn height
# ---------------------------------------------------------------------------


def test_physics_spider_walk_and_custom_servo_track_past_20_deg() -> None:
    """Verify spider_walk_forward and custom 45-deg step track accurately without 1.57-deg stall."""
    bundle = load_preset_bundle("pi0_spider")
    asm = bundle.profile.assembly
    compiled = compile_assembly(asm, root_z_m=bundle.root_z_m)

    for j_name in compiled.gpio_to_joint.values():
        j_id = mujoco.mj_name2id(compiled.model, mujoco.mjtObj.mjOBJ_JOINT, j_name)
        lo, hi = compiled.model.jnt_range[j_id]
        assert lo == pytest.approx(-math.pi / 2.0, abs=1e-4)
        assert hi == pytest.approx(math.pi / 2.0, abs=1e-4)

    runner = HeadlessMuJoCoRunner(
        compiled.model,
        compiled.gpio_to_joint,
        compiled.gpio_to_actuator,
        compiled.part_to_body,
        gpio_to_control_mode=compiled.gpio_to_control_mode,
    )
    mov = bundle.movements["spider_walk_forward"]
    sched = TrajectoryScheduler(mov, asm)
    runner.preview_pose(sched.initial_targets_rad())

    max_abs_joint_deg = 0.0
    rmses: list[float] = []
    any_fell = False
    while float(runner.data.time) < sched.duration_s:
        ctrl = sched.sample_ctrl(float(runner.data.time))
        frame = runner.step_physics(ctrl, substeps=5)
        rmses.append(frame.rmse_rad)
        any_fell = any_fell or frame.fell_over
        for j in frame.joints:
            max_abs_joint_deg = max(max_abs_joint_deg, abs(math.degrees(j.observed_rad)))

    assert not any_fell
    assert max_abs_joint_deg > 20.0
    assert (sum(rmses) / len(rmses)) < 0.05

    # Custom robot: 180-deg servo at GPIO 20 commanding +45 deg + 360-deg servo at GPIO 21.
    custom = _make_hybrid_assembly()
    comp_custom = compile_assembly(custom)
    runner_custom = HeadlessMuJoCoRunner(
        comp_custom.model,
        comp_custom.gpio_to_joint,
        comp_custom.gpio_to_actuator,
        comp_custom.part_to_body,
        gpio_to_control_mode=comp_custom.gpio_to_control_mode,
    )
    for _ in range(100):
        c_frame = runner_custom.step_physics({20: math.radians(45.0), 21: 5.25}, substeps=5)
    by_pin = {j.gpio: j for j in c_frame.joints}
    assert math.degrees(by_pin[20].observed_rad) == pytest.approx(45.0, abs=2.0)
    assert by_pin[21].observed_vel_rad_s > 4.5
