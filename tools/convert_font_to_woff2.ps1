$ErrorActionPreference = "Stop"

param(
  [string]$TargetDirectory = "."
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$legacy = Join-Path $root "convert_ttf_to_woff2.ps1"

if (-not (Test-Path $legacy)) {
  throw "Legacy converter script not found: $legacy"
}

& $legacy -TargetDirectory $TargetDirectory
