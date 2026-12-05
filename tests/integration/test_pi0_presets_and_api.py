"""Integration tests for Pi0 presets (37 humanoid + 20 spider), FastAPI REST, and /ws/sim."""

from __future__ import annotations

from fastapi.testclient import TestClient

from ninja_motion_lab.presets import load_preset_bundle
from ninja_motion_lab.server.app import create_app


def test_pi0_presets_import_exact_counts() -> None:
    humanoid = load_preset_bundle("pi0_humanoid")
    spider = load_preset_bundle("pi0_spider")

    assert len(humanoid.movements) == 37
    assert sum(len(m.steps) for m in humanoid.movements.values()) == 1278

    assert len(spider.movements) == 20
    assert sum(len(m.steps) for m in spider.movements.values()) == 566


def test_rest_and_websocket_contract() -> None:
    app = create_app()
    client = TestClient(app, base_url="http://127.0.0.1:8765")

    # 1. Health & Presets
    health = client.get("/api/health").json()
    assert health["status"] == "ok"
    assert health["mujoco_version"] == "3.10.0"

    presets = client.get("/api/presets").json()
    assert len(presets["profiles"]) >= 2
    assert len(presets["servo_gpio_allowlist"]) == 8

    spider_detail = client.get("/api/presets/pi0_spider").json()
    assert spider_detail["profile"]["builtin_movement_count"] == 20
    assert len(spider_detail["assembly"]["servos"]) == 8

    # 2. Movements list, detail & custom save
    movs = client.get("/api/movements?profile_id=pi0_humanoid").json()["movements"]
    assert len(movs) == 37

    walk = client.get("/api/movements/humanoid_walk_forward?profile_id=pi0_humanoid").json()
    assert walk["duration_ms"] > 0

    saved = client.post(
        "/api/movements",
        json={
            "id": "custom_wave",
            "label": "Custom Wave",
            "profile_id": "pi0_humanoid",
            "initial_pose_deg": {"26": 0.0},
            "steps": [{"moves": {"26": 45.0}, "speed": "M", "per_servo_speeds": {}}],
            "velocity_segments": [],
        },
    ).json()
    assert saved["evidence"]["contract_checked"] is True

    # 3. Builder validate & compile
    asm = spider_detail["assembly"]
    val = client.post("/api/builder/validate", json=asm).json()
    assert val["valid"] is True

    comp = client.post("/api/builder/compile", json=asm).json()
    assert comp["ok"] is True
    assert comp["nu"] == 8
    assert "robot_root" in comp["status"]["bodies"]

    # 4. Sim load, preview, step, status & WebSocket
    loaded = client.post(
        "/api/sim/load",
        json={"profile_id": "pi0_spider", "movement_id": "spider_walk_forward"},
    ).json()
    assert loaded["profile_id"] == "pi0_spider"

    prev = client.post("/api/sim/preview", json={"gpio_targets_deg": {"20": 25.0}}).json()
    assert prev["mode"] == "pose_preview"

    stepped = client.post(
        "/api/sim/control",
        json={"action": "step", "mode": "physics_run"},
    ).json()
    assert stepped["sim_time_s"] > 0.0

    with client.websocket_connect("/ws/sim", headers={"Host": "127.0.0.1:8765"}) as ws:
        msg = ws.receive_json()
        assert msg["type"] == "sim_snapshot"
        assert "bodies" in msg
        assert "joints" in msg

    # 5. Pi0 Export & .nml.zip Package Export/Import round-trip
    exported = client.post(
        "/api/export/pi0",
        json={
            "profile_id": "pi0_spider",
            "movement_id": "spider_walk_forward",
            "confirm_360_calibrated": False,
        },
    ).json()
    assert exported["ok"] is True
    assert "move_pins" in exported["pi0_py"]
    assert exported["pi0_json"] is not None

    zip_resp = client.post(
        "/api/package/export",
        json={
            "project_name": "SpiderPack",
            "assembly": asm,
            "movement_ids": ["spider_walk_forward"],
            "preview_png_base64": None,
        },
    )
    assert zip_resp.status_code == 200
    assert zip_resp.headers["content-type"] == "application/zip"

    imp_resp = client.post(
        "/api/package/import",
        files={"file": ("SpiderPack.nml.zip", zip_resp.content, "application/zip")},
    )
    assert imp_resp.status_code == 200
    assert imp_resp.json()["ok"] is True
    assert imp_resp.json()["project_name"] == "SpiderPack"
