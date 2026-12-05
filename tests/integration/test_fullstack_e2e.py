"""Phase 5 Full-Stack E2E integration tests and headless MuJoCo 3.10.0 RTF benchmark."""

from __future__ import annotations

import re
import time
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from ninja_motion_lab.builder.mjspec_compiler import compile_assembly
from ninja_motion_lab.engine.runtime import HeadlessMuJoCoRunner
from ninja_motion_lab.engine.trajectory import TrajectoryScheduler
from ninja_motion_lab.presets import load_preset_bundle
from ninja_motion_lab.server.app import create_app

ALL_UI_ICONS = (
    "AppIcon.png",
    "MotionLabLogo.png",
    "Sphere.png",
    "Capsule.png",
    "Box.png",
    "Cylinder.png",
    "180servo.png",
    "360servo.png",
    "Select.png",
    "Scale.png",
    "Rotate.png",
    "Move.png",
    "SnapTo.png",
    "Detach.png",
    "Delete.png",
)


def test_static_frontend_dist_and_all_icons_served() -> None:
    """FastAPI serves built frontend/dist/index.html, JS/CSS bundles, and all 15 icons."""
    client = TestClient(create_app(), base_url="http://127.0.0.1:8765")

    index_resp = client.get("/")
    assert index_resp.status_code == 200
    html = index_resp.text
    assert "<title>" in html
    assert "/assets/" in html

    asset_paths = re.findall(r'["\'](/assets/[^"\']+)["\']', html)
    assert len(asset_paths) >= 2, f"Expected JS and CSS bundles in index.html, got {asset_paths}"
    for path in asset_paths:
        resp = client.get(path)
        assert resp.status_code == 200, f"Failed to fetch built asset {path}"
        assert len(resp.content) > 0

    for icon_name in ALL_UI_ICONS:
        resp = client.get(f"/icons/{icon_name}")
        assert resp.status_code == 200, f"Missing icon /icons/{icon_name}"
        assert resp.content.startswith(b"\x89PNG\r\n\x1a\n")


def test_fullstack_client_ts_workflow_e2e() -> None:
    """Exercise every route and payload shape used by frontend/src/api/client.ts."""
    client = TestClient(create_app(), base_url="http://127.0.0.1:8765")

    # 1. Presets -> spider & humanoid
    presets = client.get("/api/presets").json()
    profile_ids = {p["id"] for p in presets["profiles"]}
    assert {"pi0_spider", "pi0_humanoid"}.issubset(profile_ids)
    assert len(presets["servo_gpio_allowlist"]) == 8

    spider = client.get("/api/presets/pi0_spider").json()
    humanoid = client.get("/api/presets/pi0_humanoid").json()
    assert spider["profile"]["joint_count"] == 8
    assert humanoid["profile"]["joint_count"] == 8

    # 2. Custom assembly (box + sphere + mg90s_180 on GPIO 20 + mg90s_360 on GPIO 21)
    custom_assembly = {
        "schema_version": "nml.assembly/1.0",
        "name": "E2E Hybrid Rover",
        "floating_base": True,
        "primitives": [
            {
                "id": "chassis_box",
                "kind": "box",
                "parent_id": None,
                "attach_site": None,
                "pos_m": [0.0, 0.0, 0.02],
                "quat_wxyz": [1.0, 0.0, 0.0, 0.0],
                "size_m": [0.03, 0.03, 0.015],
                "mass_kg": 0.05,
                "rgba": [0.55, 0.58, 0.62, 1.0],
                "mesh_asset": None,
            },
            {
                "id": "head_sphere",
                "kind": "sphere",
                "parent_id": "servo_arm",
                "attach_site": "servo_arm_horn_mount",
                "pos_m": [0.0, 0.0, 0.02],
                "quat_wxyz": [1.0, 0.0, 0.0, 0.0],
                "size_m": [0.012, 0.0, 0.0],
                "mass_kg": 0.01,
                "rgba": [0.24, 0.56, 0.88, 1.0],
                "mesh_asset": None,
            },
        ],
        "servos": [
            {
                "id": "servo_arm",
                "joint_name": "arm_joint",
                "servo_model": "mg90s_180",
                "gpio_pin": 20,
                "mounting_sign": 1,
                "parent_id": "chassis_box",
                "attach_site": "chassis_box_top",
                "pos_m": [0.0, 0.0, 0.025],
                "quat_wxyz": [1.0, 0.0, 0.0, 0.0],
                "cal_180": {
                    "angle_min_deg": -90.0,
                    "angle_center_deg": 0.0,
                    "angle_max_deg": 90.0,
                    "pulse_min_us": 500,
                    "pulse_center_us": 1500,
                    "pulse_max_us": 2500,
                    "speed_percent": 80,
                },
                "cal_360": None,
            },
            {
                "id": "servo_wheel",
                "joint_name": "drive_wheel",
                "servo_model": "mg90s_360",
                "gpio_pin": 21,
                "mounting_sign": 1,
                "parent_id": "chassis_box",
                "attach_site": "chassis_box_left",
                "pos_m": [0.0, 0.036, 0.0],
                "quat_wxyz": [1.0, 0.0, 0.0, 0.0],
                "cal_180": None,
                "cal_360": {
                    "stop_pulse_us": 1500,
                    "pulse_min_us": 500,
                    "pulse_max_us": 2500,
                    "max_rad_s": 10.5,
                    "spin_polarity": 1,
                },
            },
        ],
    }

    val = client.post("/api/builder/validate", json=custom_assembly).json()
    assert val["valid"] is True
    assert val["assigned_gpios"] == [20, 21]

    compiled = client.post("/api/builder/compile", json=custom_assembly).json()
    assert compiled["ok"] is True
    assert compiled["nu"] == 2
    assert "chassis_box" in compiled["status"]["bodies"]
    assert "servo_arm" in compiled["status"]["bodies"]
    assert "robot_root" in compiled["status"]["bodies"]

    # 3. Create & fetch custom movement
    created = client.post(
        "/api/movements",
        json={
            "id": "e2e_arm_nod",
            "label": "E2E Arm Nod",
            "profile_id": "custom_assembly",
            "initial_pose_deg": {"20": 0.0},
            "steps": [
                {"moves": {"20": 35.0}, "speed": "M", "per_servo_speeds": {}},
                {"moves": {"20": 0.0}, "speed": "M", "per_servo_speeds": {}},
            ],
            "velocity_segments": [],
        },
    ).json()
    assert created["duration_ms"] > 0
    assert created["evidence"]["contract_checked"] is True

    fetched = client.get("/api/movements/e2e_arm_nod?profile_id=custom_assembly").json()
    assert fetched["id"] == "e2e_arm_nod"

    # 4. Sim load, preview, control (play, pause, step, reset) + /ws/sim snapshot
    loaded = client.post(
        "/api/sim/load",
        json={"profile_id": "pi0_spider", "movement_id": "spider_walk_forward"},
    ).json()
    assert loaded["profile_id"] == "pi0_spider"

    previewed = client.post("/api/sim/preview", json={"gpio_targets_deg": {"20": 20.0}}).json()
    assert previewed["mode"] == "pose_preview"

    played = client.post(
        "/api/sim/control",
        json={"action": "play", "mode": "physics_run"},
    ).json()
    assert played["state"] in ("running", "completed")

    paused = client.post(
        "/api/sim/control",
        json={"action": "pause", "mode": "physics_run"},
    ).json()
    assert paused["state"] == "paused"

    stepped = client.post(
        "/api/sim/control",
        json={"action": "step", "mode": "physics_run"},
    ).json()
    assert stepped["sim_time_s"] > 0.0

    reset = client.post(
        "/api/sim/control",
        json={"action": "reset", "mode": "physics_run"},
    ).json()
    assert reset["sim_time_s"] == 0.0

    with client.websocket_connect("/ws/sim", headers={"Host": "127.0.0.1:8765"}) as ws:
        snap = ws.receive_json()
        assert snap["type"] == "sim_snapshot"
        assert "robot_root" in snap["bodies"]
        assert len(snap["joints"]) == 8

    # 5. Pi0 Export
    exp = client.post(
        "/api/export/pi0",
        json={
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "confirm_360_calibrated": False,
        },
    ).json()
    assert exp["ok"] is True
    assert exp["pi0_json"] is not None
    assert "robot.servos.move_pins(" in exp["pi0_py"]

    # 6. Package export/import (.nml.zip round-trip)
    pkg_resp = client.post(
        "/api/package/export",
        json={
            "project_name": "E2E_Spider",
            "assembly": spider["assembly"],
            "movement_ids": ["spider_walk_forward"],
            "preview_png_base64": None,
        },
    )
    assert pkg_resp.status_code == 200
    imp = client.post(
        "/api/package/import",
        files={"file": ("E2E_Spider.nml.zip", pkg_resp.content, "application/zip")},
    ).json()
    assert imp["ok"] is True
    assert imp["project_name"] == "E2E_Spider"

    # 7. BLE Mock Rehearsal lifecycle matching client.ts BleStatus expectations
    with patch("bleak.BleakScanner.discover", new=AsyncMock(return_value=[])):
        scan = client.post("/api/ble/scan").json()
    assert any(d["id"] == "mock-pi0" for d in scan["devices"])

    conn = client.post("/api/ble/connect", json={"device_id": "mock-pi0"}).json()
    assert conn["connected"] is True
    assert conn["mode"] == "mock"
    assert conn["pin_check"]["compatible"] is True

    run_res = client.post(
        "/api/ble/run",
        json={
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "user_confirmed": True,
        },
    ).json()
    assert run_res["connected"] is True
    assert run_res["execution_status"] == "running"
    assert isinstance(run_res["logs"], list)

    mir_res = client.post("/api/ble/mirror", json={"moves_deg": {"20": 10.0}}).json()
    assert mir_res["connected"] is True

    save_res = client.post(
        "/api/ble/save-action",
        json={
            "action_name": "e2e_spider_walk",
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "overwrite": True,
            "user_confirmed": True,
        },
    ).json()
    assert save_res["connected"] is True

    chat_res = client.post("/api/ble/chat", json={"text": "Hello NinjaAgent"}).json()
    assert chat_res["ok"] is True
    assert "stock NinjaRobotPi0" in chat_res["stock_pi0_note"]

    stop_res = client.post("/api/ble/stop").json()
    assert stop_res["execution_status"] == "stopped"

    disc_res = client.post("/api/ble/disconnect").json()
    assert disc_res["connected"] is False


def test_headless_8_servo_mujoco_rtf_benchmark() -> None:
    """Verify headless 8-servo MuJoCo 3.10.0 achieves Real-Time Factor RTF >= 1.0."""
    bundle = load_preset_bundle("pi0_spider")
    compiled = compile_assembly(bundle.profile.assembly, root_z_m=bundle.root_z_m)
    runner = HeadlessMuJoCoRunner(
        compiled.model,
        compiled.gpio_to_joint,
        compiled.gpio_to_actuator,
        compiled.part_to_body,
    )
    scheduler = TrajectoryScheduler(
        bundle.movements["spider_walk_forward"],
        bundle.profile.assembly,
    )
    runner.preview_pose(scheduler.initial_targets_rad())

    # Simulate 2.0 s of physics (200 control ticks @ 100 Hz = 1,000 physics steps @ 500 Hz)
    t0 = time.perf_counter()
    for _ in range(200):
        ctrl = scheduler.sample_ctrl(float(runner.data.time))
        runner.step_physics(ctrl, substeps=5)
    wall_s = max(1e-6, time.perf_counter() - t0)
    sim_s = float(runner.data.time)
    rtf = sim_s / wall_s
    print(f"\n[Benchmark] 8-servo Pi0 Spider: sim={sim_s:.2f}s wall={wall_s:.4f}s RTF={rtf:.1f}x")
    assert rtf >= 1.0, f"Expected RTF >= 1.0 on Intel Mac, got {rtf:.2f}x"
