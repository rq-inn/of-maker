$ErrorActionPreference = "Stop"

param(
  [string]$TargetDirectory = "."
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$workspace = Split-Path -Parent $root
$tools = Join-Path $workspace ".codex-fonttools"
New-Item -ItemType Directory -Force -Path $tools | Out-Null

$pyZip = Join-Path $tools "python-3.13.11-embed-amd64.zip"
$pyDir = Join-Path $tools "python313"

if (-not (Test-Path $pyZip)) {
  curl.exe -L "https://www.python.org/ftp/python/3.13.11/python-3.13.11-embed-amd64.zip" -o $pyZip
}
if (-not (Test-Path $pyDir)) {
  Expand-Archive -LiteralPath $pyZip -DestinationPath $pyDir -Force
}

$fonttoolsJson = Invoke-RestMethod "https://pypi.org/pypi/fonttools/json"
$brotliJson = Invoke-RestMethod "https://pypi.org/pypi/Brotli/json"
$fonttoolsFile = $fonttoolsJson.urls | Where-Object { $_.filename -like "fonttools-*-py3-none-any.whl" } | Select-Object -First 1
$brotliFile = $brotliJson.urls | Where-Object { $_.filename -like "brotli-*-cp313-cp313-win_amd64.whl" } | Select-Object -First 1

if (-not $fonttoolsFile) { throw "fonttools wheel not found." }
if (-not $brotliFile) { throw "brotli wheel not found." }

$fonttoolsWheel = Join-Path $tools $fonttoolsFile.filename
$brotliWheel = Join-Path $tools $brotliFile.filename
if (-not (Test-Path $fonttoolsWheel)) { curl.exe -L $fonttoolsFile.url -o $fonttoolsWheel }
if (-not (Test-Path $brotliWheel)) { curl.exe -L $brotliFile.url -o $brotliWheel }

$fonttoolsZip = Join-Path $tools "fonttools.zip"
$brotliZip = Join-Path $tools "brotli.zip"
Copy-Item -LiteralPath $fonttoolsWheel -Destination $fonttoolsZip -Force
Copy-Item -LiteralPath $brotliWheel -Destination $brotliZip -Force

$fonttoolsPkg = Join-Path $tools "fonttools_pkg"
$brotliPkg = Join-Path $tools "brotli_pkg"
if (Test-Path $fonttoolsPkg) { Remove-Item -Recurse -Force $fonttoolsPkg }
if (Test-Path $brotliPkg) { Remove-Item -Recurse -Force $brotliPkg }
Expand-Archive -LiteralPath $fonttoolsZip -DestinationPath $fonttoolsPkg -Force
Expand-Archive -LiteralPath $brotliZip -DestinationPath $brotliPkg -Force

$py = Join-Path $pyDir "python.exe"
$script = Join-Path $tools "font_to_woff2.py"

@"
import pathlib
import sys
sys.path.insert(0, r"$brotliPkg")
sys.path.insert(0, r"$fonttoolsPkg")
from fontTools.ttLib import TTFont

target_dir = pathlib.Path(r"$((Resolve-Path $TargetDirectory).Path)")
for pattern in ("*.ttf", "*.otf"):
    for font_path in target_dir.glob(pattern):
        out_path = font_path.with_suffix(".woff2")
        font = TTFont(str(font_path))
        font.flavor = "woff2"
        font.save(str(out_path))
        print(f"Converted: {font_path.name} -> {out_path.name}")
"@ | Set-Content -LiteralPath $script -Encoding UTF8

& $py $script
