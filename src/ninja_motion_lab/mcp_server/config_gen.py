"""Generates MCP client configs for Claude Code, OpenAI Codex, and Google Antigravity."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _default_python_executable(project_root: Path) -> str:
    unix_py = project_root / ".venv" / "bin" / "python"
    win_py = project_root / ".venv" / "Scripts" / "python.exe"
    if unix_py.exists():
        return str(unix_py.resolve())
    if win_py.exists():
        return str(win_py.resolve())
    return str(Path(sys.executable).resolve())


def generate_mcp_configs(
    project_root: Path,
    *,
    python_executable: str | None = None,
) -> dict[str, Path]:
    """Write .mcp.json, .codex/config.toml, and .agents/mcp_config.json under project_root."""
    root = project_root.resolve()
    py_bin = python_executable or _default_python_executable(root)
    is_win = py_bin.lower().endswith(".exe")
    rel_py = ".venv\\Scripts\\python.exe" if is_win else ".venv/bin/python"

    # 1. Claude Code (.mcp.json)
    claude_path = root / ".mcp.json"
    claude_cfg = {
        "mcpServers": {
            "ninja-motion-lab": {
                "command": f"${{CLAUDE_PROJECT_DIR:-.}}/{rel_py}" if not is_win else py_bin,
                "args": ["-m", "ninja_motion_lab.cli", "mcp"],
            }
        }
    }
    claude_path.write_text(json.dumps(claude_cfg, indent=2) + "\n", encoding="utf-8")

    # 2. OpenAI Codex (.codex/config.toml)
    codex_dir = root / ".codex"
    codex_dir.mkdir(parents=True, exist_ok=True)
    codex_path = codex_dir / "config.toml"
    codex_cmd_escaped = py_bin.replace("\\", "\\\\")
    codex_cwd_escaped = str(root).replace("\\", "\\\\")
    codex_toml = (
        "[mcp_servers.ninja_motion_lab]\n"
        f'command = "{codex_cmd_escaped}"\n'
        'args = ["-m", "ninja_motion_lab.cli", "mcp"]\n'
        f'cwd = "{codex_cwd_escaped}"\n'
        "startup_timeout_sec = 10\n"
        "tool_timeout_sec = 120\n"
    )
    codex_path.write_text(codex_toml, encoding="utf-8")

    # 3. Google Antigravity (.agents/mcp_config.json)
    agy_dir = root / ".agents"
    agy_dir.mkdir(parents=True, exist_ok=True)
    agy_path = agy_dir / "mcp_config.json"
    agy_cfg = {
        "mcpServers": {
            "ninja-motion-lab": {
                "command": py_bin,
                "args": ["-m", "ninja_motion_lab.cli", "mcp"],
            }
        }
    }
    agy_path.write_text(json.dumps(agy_cfg, indent=2) + "\n", encoding="utf-8")

    return {
        "claude_code": claude_path,
        "openai_codex": codex_path,
        "google_antigravity": agy_path,
    }
