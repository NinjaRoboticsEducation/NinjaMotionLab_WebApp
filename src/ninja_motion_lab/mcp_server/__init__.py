"""MCP stdio server, lab.* tool handlers, and AI client config generator."""

from __future__ import annotations

from ninja_motion_lab.mcp_server.config_gen import generate_mcp_configs
from ninja_motion_lab.mcp_server.server import create_mcp_server, run_stdio_server

__all__ = ["generate_mcp_configs", "create_mcp_server", "run_stdio_server"]
