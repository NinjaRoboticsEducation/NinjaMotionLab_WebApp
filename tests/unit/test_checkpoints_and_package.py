"""Unit tests for mjSTATE_INTEGRATION checkpoint determinism and .nml.zip security."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import numpy as np
import pytest

from ninja_motion_lab.builder.mjspec_compiler import compile_assembly
from ninja_motion_lab.engine.runtime import HeadlessMuJoCoRunner
from ninja_motion_lab.exporters.package_io import (
    read_nml_bundle,
    read_nml_bundle_bytes,
    write_nml_bundle,
)
from ninja_motion_lab.presets import build_pi0_spider_assembly


def test_mjstate_integration_checkpoint_is_bit_exact() -> None:
    compiled = compile_assembly(build_pi0_spider_assembly(), root_z_m=0.073)
    runner = HeadlessMuJoCoRunner(
        compiled.model,
        compiled.gpio_to_joint,
        compiled.gpio_to_actuator,
        compiled.part_to_body,
    )
    cp = runner.save_checkpoint()

    ctrl = {20: 0.3, 21: -0.2, 24: 0.25}
    f1 = runner.step_physics(ctrl, substeps=25)
    runner.restore_checkpoint(cp)
    f2 = runner.step_physics(ctrl, substeps=25)

    assert f1.sim_time_s == f2.sim_time_s
    assert np.allclose(f1.qpos, f2.qpos, atol=1e-6)
    assert np.array_equal(f1.qpos, f2.qpos)


def test_nml_zip_roundtrip_and_tamper_detection(tmp_path: Path) -> None:
    dest = tmp_path / "spider_test.nml.zip"
    asm = build_pi0_spider_assembly()
    compiled = compile_assembly(asm, root_z_m=0.073)

    write_nml_bundle(
        dest_path=dest,
        manifest={
            "project_name": "Spider Test",
            "app_version": "1.0.0",
            "mujoco_version": "3.10.0",
        },
        robot_nml_json=asm.model_dump_json(),
        model_xml=compiled.xml,
        movements={"walk": '{"id":"walk"}'},
        exports={"walk.pi0.py": "run_movement()\n"},
        assets={"mesh.bin": b"123456"},
        preview_png=b"\x89PNG\r\n\x1a\n",
    )
    loaded = read_nml_bundle(dest)
    assert "manifest.json" in loaded
    assert "robot.nml.json" in loaded
    assert "model.xml" in loaded
    assert loaded["assets/mesh.bin"] == b"123456"

    # Tamper with robot.nml.json and verify SHA-256 mismatch is caught
    tampered_buf = io.BytesIO()
    with zipfile.ZipFile(dest, "r") as zin, zipfile.ZipFile(tampered_buf, "w") as zout:
        for item in zin.infolist():
            data = zin.read(item)
            if item.filename == "robot.nml.json":
                data = data + b" "
            zout.writestr(item, data)
    with pytest.raises(ValueError, match="checksum mismatch"):
        read_nml_bundle_bytes(tampered_buf.getvalue())


def test_nml_zip_blocks_zipslip_traversal() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("../evil.txt", b"pwned")
    with pytest.raises(ValueError, match="Unsafe archive entry"):
        read_nml_bundle_bytes(buf.getvalue())
