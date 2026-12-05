#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

PYTHON_BIN="$ROOT_DIR/.venv/bin/python"
if [ ! -x "$PYTHON_BIN" ]; then
  echo "Error: .venv not found. Please run ./install.sh first." >&2
  exit 1
fi

case "${1:-}" in
  --setup-mcp)
    shift
    exec "$PYTHON_BIN" -m ninja_motion_lab.cli setup-mcp "$@"
    ;;
  mcp)
    shift
    exec "$PYTHON_BIN" -m ninja_motion_lab.cli mcp "$@"
    ;;
  --headless)
    shift
    exec "$PYTHON_BIN" -m ninja_motion_lab.cli serve --no-browser "$@"
    ;;
  serve|validate|simulate|export|setup-mcp)
    exec "$PYTHON_BIN" -m ninja_motion_lab.cli "$@"
    ;;
  *)
    exec "$PYTHON_BIN" -m ninja_motion_lab.cli serve "$@"
    ;;
esac
