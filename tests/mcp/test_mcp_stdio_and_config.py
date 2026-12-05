"""MCP stdio stream hygiene, config generation, and lab.* tool tests."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from ninja_motion_lab.mcp_server.config_gen import generate_mcp_configs
from ninja_motion_lab.mcp_server.tools import LabToolContext


def test_setup_mcp_generates_all_three_client_configs(tmp_path: Path) -> None:
    written = generate_mcp_configs(tmp_path)
    assert written["claude_code"].name == ".mcp.json"
    assert written["openai_codex"].name == "config.toml"
    assert written["google_antigravity"].name == "mcp_config.json"

    claude = json.loads(written["claude_code"].read_text(encoding="utf-8"))
    assert "ninja-motion-lab" in claude["mcpServers"]

    codex_txt = written["openai_codex"].read_text(encoding="utf-8")
    assert "[mcp_servers.ninja_motion_lab]" in codex_txt

    agy = json.loads(written["google_antigravity"].read_text(encoding="utf-8"))
    assert "ninja-motion-lab" in agy["mcpServers"]


def test_lab_tool_context_end_to_end(tmp_path: Path) -> None:
    ctx = LabToolContext(state_dir=tmp_path)
    profs = ctx.list_profiles()
    assert profs["ok"] is True
    assert len(profs["profiles"]) == 2

    sim = ctx.run_simulation(profile_id="pi0_spider", movement_id="spider_walk_forward")
    assert sim["ok"] is True
    assert sim["sim_time_s"] > 0.0

    res = ctx.get_result(sim["result_id"])
    assert res["ok"] is True
    assert res["result"]["evidence"]["simulation_tested"] is True
    assert res["result"]["evidence"]["physically_validated"] is False

    staged = ctx.prepare_physical_test("pi0_spider", "spider_walk_forward")
    assert staged["ok"] is True
    assert staged["physical_test"]["requires_human_confirmation"] is True


def test_mcp_stdio_zero_stdout_pollution() -> None:
    """Verify `python -m ninja_motion_lab.cli mcp` emits strictly valid JSON-RPC on stdout."""
    proc = subprocess.Popen(
        [sys.executable, "-m", "ninja_motion_lab.cli", "mcp"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    assert proc.stdin is not None
    assert proc.stdout is not None
    try:
        init_req = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "pytest", "version": "1.0.0"},
            },
        }
        proc.stdin.write(json.dumps(init_req) + "\n")
        proc.stdin.flush()

        line = proc.stdout.readline()
        assert line.strip(), "Expected JSON-RPC initialize response on stdout"
        parsed = json.loads(line)
        assert parsed["jsonrpc"] == "2.0"
        assert parsed["id"] == 1
        assert "result" in parsed
    finally:
        proc.terminate()
        proc.wait(timeout=5)
