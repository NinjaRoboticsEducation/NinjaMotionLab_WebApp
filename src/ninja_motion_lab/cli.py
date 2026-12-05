"""CLI entrypoint for Ninja Motion Lab (serve, mcp, validate, simulate, export, setup-mcp)."""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
import webbrowser
from collections.abc import Sequence
from pathlib import Path

from ninja_motion_lab import __version__
from ninja_motion_lab.builder.tree_validator import validate_assembly_tree
from ninja_motion_lab.mcp_server.config_gen import generate_mcp_configs
from ninja_motion_lab.mcp_server.server import run_stdio_server
from ninja_motion_lab.mcp_server.tools import LabToolContext
from ninja_motion_lab.schemas.assembly import RobotAssembly


def _open_browser_delayed(url: str, delay_s: float = 1.0) -> None:
    def _worker() -> None:
        time.sleep(delay_s)
        webbrowser.open(url)

    t = threading.Thread(target=_worker, daemon=True)
    t.start()


def _cmd_serve(args: argparse.Namespace) -> int:
    import uvicorn

    url = f"http://{args.host}:{args.port}"
    if not args.no_browser:
        _open_browser_delayed(url)
    uvicorn.run(
        "ninja_motion_lab.server.app:app",
        host=args.host,
        port=args.port,
        log_level="info",
    )
    return 0


def _cmd_mcp(_args: argparse.Namespace) -> int:
    run_stdio_server()
    return 0


def _cmd_setup_mcp(args: argparse.Namespace) -> int:
    root = Path(args.root).resolve() if args.root else Path.cwd().resolve()
    written = generate_mcp_configs(root)
    print(json.dumps({k: str(v) for k, v in written.items()}, indent=2))
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    path = Path(args.file)
    assembly = RobotAssembly.model_validate_json(path.read_text(encoding="utf-8"))
    report = validate_assembly_tree(assembly)
    print(
        json.dumps(
            {
                "valid": report.valid,
                "errors": report.errors,
                "warnings": report.warnings,
                "assigned_gpios": report.assigned_gpios,
            },
            indent=2,
        )
    )
    return 0 if report.valid else 1


def _cmd_simulate(args: argparse.Namespace) -> int:
    ctx = LabToolContext()
    res = ctx.run_simulation(profile_id=args.preset, movement_id=args.movement)
    print(json.dumps(res, indent=2))
    return 0 if res.get("ok") else 1


def _cmd_export(args: argparse.Namespace) -> int:
    ctx = LabToolContext()
    res = ctx.export_movement(
        profile_id=args.preset,
        movement_id=args.movement,
        confirm_360_calibrated=args.confirm_360,
    )
    if not res.get("ok"):
        print(json.dumps(res, indent=2), file=sys.stderr)
        return 1
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    if res.get("pi0_json"):
        (out_dir / f"{args.movement}.pi0.json").write_text(str(res["pi0_json"]), encoding="utf-8")
    (out_dir / f"{args.movement}.pi0.py").write_text(str(res["pi0_py"]), encoding="utf-8")
    print(json.dumps({"ok": True, "out_dir": str(out_dir.resolve())}, indent=2))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ninja-motion-lab",
        description="Ninja Motion Lab physics simulator, 3D builder, MCP server, and BLE bridge.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p_serve = sub.add_parser("serve", help="Start local FastAPI + WebSocket server on 127.0.0.1")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8765)
    p_serve.add_argument("--no-browser", action="store_true")
    p_serve.set_defaults(func=_cmd_serve)

    p_mcp = sub.add_parser("mcp", help="Run MCP JSON-RPC stdio server (zero stdout logs)")
    p_mcp.set_defaults(func=_cmd_mcp)

    p_setup = sub.add_parser(
        "setup-mcp", help="Generate .mcp.json, .codex/config.toml, and .agents/mcp_config.json"
    )
    p_setup.add_argument("--root", default=None)
    p_setup.set_defaults(func=_cmd_setup_mcp)

    p_val = sub.add_parser("validate", help="Validate a robot.nml.json assembly file")
    p_val.add_argument("file", help="Path to robot.nml.json")
    p_val.set_defaults(func=_cmd_validate)

    p_sim = sub.add_parser("simulate", help="Run a headless MuJoCo physics simulation")
    p_sim.add_argument("--preset", default="pi0_spider", choices=["pi0_spider", "pi0_humanoid"])
    p_sim.add_argument("--movement", required=True)
    p_sim.add_argument("--headless", action="store_true")
    p_sim.set_defaults(func=_cmd_simulate)

    p_exp = sub.add_parser("export", help="Export .pi0.json and .pi0.py for a movement")
    p_exp.add_argument("--preset", default="pi0_spider", choices=["pi0_spider", "pi0_humanoid"])
    p_exp.add_argument("--movement", required=True)
    p_exp.add_argument("--out-dir", default="exports")
    p_exp.add_argument("--confirm-360", action="store_true")
    p_exp.set_defaults(func=_cmd_export)

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
