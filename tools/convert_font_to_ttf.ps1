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
$fonttoolsFile = $fonttoolsJson.urls | Where-Object { $_.filename -like "fonttools-*-py3-none-any.whl" } | Select-Object -First 1

if (-not $fonttoolsFile) { throw "fonttools wheel not found." }

$fonttoolsWheel = Join-Path $tools $fonttoolsFile.filename
if (-not (Test-Path $fonttoolsWheel)) { curl.exe -L $fonttoolsFile.url -o $fonttoolsWheel }

$fonttoolsZip = Join-Path $tools "fonttools.zip"
Copy-Item -LiteralPath $fonttoolsWheel -Destination $fonttoolsZip -Force

$fonttoolsPkg = Join-Path $tools "fonttools_pkg"
if (Test-Path $fonttoolsPkg) { Remove-Item -Recurse -Force $fonttoolsPkg }
Expand-Archive -LiteralPath $fonttoolsZip -DestinationPath $fonttoolsPkg -Force

$py = Join-Path $pyDir "python.exe"
$script = Join-Path $tools "font_to_ttf.py"

@"
import pathlib
import sys
sys.path.insert(0, r"$fonttoolsPkg")
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib import newTable

TRUETYPE_SFNT = "\x00\x01\x00\x00"

target_dir = pathlib.Path(r"$((Resolve-Path $TargetDirectory).Path)")
for pattern in ("*.otf", "*.ttf", "*.woff2"):
    for font_path in target_dir.glob(pattern):
        out_path = font_path.with_suffix(".ttf")
        font = TTFont(str(font_path))
        if font.sfntVersion == TRUETYPE_SFNT and font.flavor is None:
            print(f"Skipped: {font_path.name} is already a TrueType TTF.")
            continue
        glyph_order = font.getGlyphOrder()
        glyph_set = font.getGlyphSet()
        glyf_table = newTable("glyf")
        glyf_table.glyphs = {}
        glyf_table.glyphOrder = glyph_order
        for glyph_name in glyph_order:
            pen = TTGlyphPen(glyph_set)
            quad_pen = Cu2QuPen(pen, max_err=1.0, reverse_direction=False)
            glyph_set[glyph_name].draw(quad_pen)
            glyf_table.glyphs[glyph_name] = pen.glyph()
        font["glyf"] = glyf_table
        if "CFF " in font:
            del font["CFF "]
        if "VORG" in font:
            del font["VORG"]
        font.sfntVersion = TRUETYPE_SFNT
        font.flavor = None
        font.save(str(out_path))
        print(f"Converted: {font_path.name} -> {out_path.name}")
"@ | Set-Content -LiteralPath $script -Encoding UTF8

& $py $script
