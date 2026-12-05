param(
    [switch]$Headless,
    [switch]$SetupMcp,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

$PythonBin = Join-Path $RootDir ".venv\Scripts\python.exe"
if (-not (Test-Path $PythonBin)) {
    Write-Error ".venv not found. Please run .\install.ps1 first."
    exit 1
}

if ($SetupMcp) {
    & $PythonBin -m ninja_motion_lab.cli setup-mcp @ExtraArgs
    exit $LASTEXITCODE
}

if ($ExtraArgs.Count -gt 0 -and $ExtraArgs[0] -eq "mcp") {
    $Rest = if ($ExtraArgs.Count -gt 1) { $ExtraArgs[1..($ExtraArgs.Count - 1)] } else { @() }
    & $PythonBin -m ninja_motion_lab.cli mcp @Rest
    exit $LASTEXITCODE
}

if ($Headless) {
    & $PythonBin -m ninja_motion_lab.cli serve --no-browser @ExtraArgs
    exit $LASTEXITCODE
}

& $PythonBin -m ninja_motion_lab.cli serve @ExtraArgs
exit $LASTEXITCODE
