$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

Write-Host "[1/4] Checking Python / uv toolchain..."
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    Write-Host "Installing uv (standalone Python environment manager)..."
    powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
    $env:PATH = "$env:USERPROFILE\.local\bin;$env:USERPROFILE\.cargo\bin;$env:PATH"
}

Write-Host "[2/4] Creating isolated Python 3.12 environment (.venv)..."
if (Get-Command uv -ErrorAction SilentlyContinue) {
    uv python install 3.12
    uv venv --python 3.12 --clear .venv
    Write-Host "[3/4] Installing pinned mujoco==3.10.0 and Ninja Motion Lab dependencies..."
    uv pip install --python .venv\Scripts\python.exe -e ".[dev]"
} else {
    py -3.12 -m venv .venv
    .venv\Scripts\python.exe -m pip install --upgrade pip
    .venv\Scripts\python.exe -m pip install -e ".[dev]"
}

Write-Host "[4/4] Verifying MuJoCo 3.10.0 headless physics engine..."
.venv\Scripts\python.exe -c "import mujoco, bleak, fastapi, mcp; assert mujoco.__version__ == '3.10.0'; print('OK: MuJoCo', mujoco.__version__)"

Write-Host "Installation complete! Start the app with: .\run.ps1"
