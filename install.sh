#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"

echo "[1/4] Checking Python / uv toolchain..."
if ! command -v uv >/dev/null 2>&1; then
  echo "Installing uv (standalone Python environment manager)..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
fi

echo "[2/4] Creating isolated Python 3.12 environment (.venv)..."
if command -v uv >/dev/null 2>&1; then
  uv python install 3.12
  uv venv --python 3.12 --clear .venv
  echo "[3/4] Installing pinned mujoco==3.10.0 and Ninja Motion Lab dependencies..."
  uv pip install --python .venv/bin/python -e ".[dev]"
else
  PYTHON_BIN="$(command -v python3.12 || command -v python3.11 || command -v python3)"
  "$PYTHON_BIN" -m venv .venv
  .venv/bin/python -m pip install --upgrade pip
  .venv/bin/python -m pip install -e ".[dev]"
fi

echo "[4/4] Verifying MuJoCo 3.10.0 headless physics engine..."
.venv/bin/python -c "import mujoco, bleak, fastapi, mcp; assert mujoco.__version__ == '3.10.0', mujoco.__version__; print('OK: MuJoCo', mujoco.__version__)"

echo "Installation complete! Start the app with: ./run.sh"
