(function () {
  if (window.__OUTLINE_FONT_MAKER_UNSUPPORTED_MOBILE__) {
    return;
  }

  const KEY_MODE = "key";
  const U_MODE = "u";
  const KEY_CHARSET = [
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    ..."abcdefghijklmnopqrstuvwxyz",
    ..."0123456789"
  ];
  const KEYBOARD_ROWS = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
    ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
    ["Z", "X", "C", "V", "B", "N", "M"],
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
    ["z", "x", "c", "v", "b", "n", "m"]
  ];
  const DEFAULT_U_SLOT_COUNT = 64;
  const U_SLOT_PAGE_SIZE = 64;

  const state = {
    activeSlotIdByMode: {
      [KEY_MODE]: `key:${KEY_CHARSET[0]}`,
      [U_MODE]: "u:1"
    },
    sourceImage: null,
    sourceName: "",
    processedCanvas: null,
    glyphsByMode: {
      [KEY_MODE]: new Map(),
      [U_MODE]: new Map()
    },
    thresholdBias: 0,
    paddingRatio: 0.08,
    glyphResolution: 256,
    traceGrid: 64,
    invert: false,
    mode: KEY_MODE,
    languages: [],
    messages: new Map(),
    languageNumber: 1,
    uSlotCount: DEFAULT_U_SLOT_COUNT,
    lastStatusKey: "",
    lastStatusVars: undefined
  };

  const TTF_HELPER_SCRIPT = [
    '$ErrorActionPreference = "Stop"',
    "",
    "param(",
    '  [string]$TargetDirectory = "."',
    ")",
    "",
    "$root = Split-Path -Parent $MyInvocation.MyCommand.Path",
    "$workspace = Split-Path -Parent $root",
    '$tools = Join-Path $workspace ".codex-fonttools"',
    "New-Item -ItemType Directory -Force -Path $tools | Out-Null",
    "",
    '$pyZip = Join-Path $tools "python-3.13.11-embed-amd64.zip"',
    '$pyDir = Join-Path $tools "python313"',
    "",
    "if (-not (Test-Path $pyZip)) {",
    '  curl.exe -L "https://www.python.org/ftp/python/3.13.11/python-3.13.11-embed-amd64.zip" -o $pyZip',
    "}",
    "if (-not (Test-Path $pyDir)) {",
    "  Expand-Archive -LiteralPath $pyZip -DestinationPath $pyDir -Force",
    "}",
    "",
    '$fonttoolsJson = Invoke-RestMethod "https://pypi.org/pypi/fonttools/json"',
    '$fonttoolsFile = $fonttoolsJson.urls | Where-Object { $_.filename -like "fonttools-*-py3-none-any.whl" } | Select-Object -First 1',
    "",
    'if (-not $fonttoolsFile) { throw "fonttools wheel not found." }',
    "",
    '$fonttoolsWheel = Join-Path $tools $fonttoolsFile.filename',
    "if (-not (Test-Path $fonttoolsWheel)) { curl.exe -L $fonttoolsFile.url -o $fonttoolsWheel }",
    "",
    '$fonttoolsZip = Join-Path $tools "fonttools.zip"',
    "Copy-Item -LiteralPath $fonttoolsWheel -Destination $fonttoolsZip -Force",
    "",
    '$fonttoolsPkg = Join-Path $tools "fonttools_pkg"',
    "if (Test-Path $fonttoolsPkg) { Remove-Item -Recurse -Force $fonttoolsPkg }",
    "Expand-Archive -LiteralPath $fonttoolsZip -DestinationPath $fonttoolsPkg -Force",
    "",
    '$py = Join-Path $pyDir "python.exe"',
    '$script = Join-Path $tools "font_to_ttf.py"',
    "",
    '@"',
    "import pathlib",
    "import sys",
    'sys.path.insert(0, r"$fonttoolsPkg")',
    "from fontTools.pens.cu2quPen import Cu2QuPen",
    "from fontTools.pens.ttGlyphPen import TTGlyphPen",
    "from fontTools.ttLib import TTFont",
    "from fontTools.ttLib import newTable",
    "",
    'TRUETYPE_SFNT = "\\x00\\x01\\x00\\x00"',
    'target_dir = pathlib.Path(r"$((Resolve-Path $TargetDirectory).Path)")',
    'for pattern in ("*.otf", "*.ttf", "*.woff2"):',
    "    for font_path in target_dir.glob(pattern):",
    '        out_path = font_path.with_suffix(".ttf")',
    "        font = TTFont(str(font_path))",
    "        if font.sfntVersion == TRUETYPE_SFNT and font.flavor is None:",
    '            print(f"Skipped: {font_path.name} is already a TrueType TTF.")',
    "            continue",
    "        glyph_order = font.getGlyphOrder()",
    "        glyph_set = font.getGlyphSet()",
    '        glyf_table = newTable("glyf")',
    "        glyf_table.glyphs = {}",
    "        glyf_table.glyphOrder = glyph_order",
    "        for glyph_name in glyph_order:",
    "            pen = TTGlyphPen(glyph_set)",
    "            quad_pen = Cu2QuPen(pen, max_err=1.0, reverse_direction=False)",
    "            glyph_set[glyph_name].draw(quad_pen)",
    "            glyf_table.glyphs[glyph_name] = pen.glyph()",
    '        font["glyf"] = glyf_table',
    '        if "CFF " in font:',
    '            del font["CFF "]',
    '        if "VORG" in font:',
    '            del font["VORG"]',
    "        font.sfntVersion = TRUETYPE_SFNT",
    "        font.flavor = None",
    "        font.save(str(out_path))",
    '        print(f"Converted: {font_path.name} -> {out_path.name}")',
    '"@ | Set-Content -LiteralPath $script -Encoding UTF8',
    "",
    "& $py $script"
  ].join("\n");

  const els = {
    fileInput: document.getElementById("fileInput"),
    processButton: document.getElementById("processButton"),
    thresholdRange: document.getElementById("thresholdRange"),
    thresholdValue: document.getElementById("thresholdValue"),
    paddingRange: document.getElementById("paddingRange"),
    paddingValue: document.getElementById("paddingValue"),
    glyphResolutionSelect: document.getElementById("glyphResolutionSelect"),
    invertToggle: document.getElementById("invertToggle"),
    sourceCanvas: document.getElementById("sourceCanvas"),
    processedCanvas: document.getElementById("processedCanvas"),
    dropZone: document.getElementById("dropZone"),
    charGrid: document.getElementById("charGrid"),
    activeCharLabel: document.getElementById("activeCharLabel"),
    registerButton: document.getElementById("registerButton"),
    clearButton: document.getElementById("clearButton"),
    clearAllButton: document.getElementById("clearAllButton"),
    countText: document.getElementById("countText"),
    statusText: document.getElementById("statusText"),
    fontFamilyInput: document.getElementById("fontFamilyInput"),
    fontStyleInput: document.getElementById("fontStyleInput"),
    traceGridSelect: document.getElementById("traceGridSelect"),
    downloadGlyphSheetButton: document.getElementById("downloadGlyphSheetButton"),
    downloadKeyboardButton: document.getElementById("downloadKeyboardButton"),
    downloadMappingButton: document.getElementById("downloadMappingButton"),
    downloadTtfButton: document.getElementById("downloadTtfButton"),
    downloadWoff2HelperButton: document.getElementById("downloadWoff2HelperButton"),
    languageSelect: document.getElementById("languageSelect"),
    modeSelect: document.getElementById("modeSelect")
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function createCanvas(size) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }

  function configurePixelatedContext(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    if ("imageSmoothingQuality" in ctx) {
      ctx.imageSmoothingQuality = "low";
    }
  }

  function clearCanvas(canvas) {
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;

    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      const next = text[index + 1];

      if (char === "\"") {
        if (inQuotes && next === "\"") {
          cell += "\"";
          index += 1;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }

      if (char === "," && !inQuotes) {
        row.push(cell);
        cell = "";
        continue;
      }

      if ((char === "\n" || char === "\r") && !inQuotes) {
        if (char === "\r" && next === "\n") {
          index += 1;
        }
        row.push(cell);
        if (row.some((entry) => entry.length > 0)) {
          rows.push(row);
        }
        row = [];
        cell = "";
        continue;
      }

      cell += char;
    }

    row.push(cell);
    if (row.some((entry) => entry.length > 0)) {
      rows.push(row);
    }

    if (!rows.length) return [];
    const [header, ...body] = rows;
    return body.map((columns) => Object.fromEntries(
      header.map((key, columnIndex) => [key, columns[columnIndex] || ""])
    ));
  }

  async function loadCsvResources() {
    const [languageText, messageText] = await Promise.all([
      fetch("./language.csv").then((response) => response.text()),
      fetch("./message.csv").then((response) => response.text())
    ]);

    state.languages = parseCsv(languageText);
    state.messages = new Map(
      parseCsv(messageText).map((entry) => [entry.key, entry])
    );
  }

  function resolveMessageColumn() {
    return `name_L${state.languageNumber}`;
  }

  function getMessageEntry(key) {
    return state.messages.get(key) || {};
  }

  function t(key, vars) {
    const entry = getMessageEntry(key);
    const template = entry[resolveMessageColumn()] || entry.name_L2 || key;
    return template.replace(/\{(\w+)\}/g, (_, name) => {
      if (!vars || vars[name] === undefined || vars[name] === null) {
        return "";
      }
      return String(vars[name]);
    });
  }

  function setStatusByKey(key, vars) {
    state.lastStatusKey = key;
    state.lastStatusVars = vars;
    els.statusText.textContent = t(key, vars);
  }

  function detectInitialLanguageNumber() {
    const browserLanguage = (navigator.language || "").toLowerCase();
    if (browserLanguage.startsWith("ja")) return 1;
    if (browserLanguage.startsWith("zh-tw") || browserLanguage.startsWith("zh-hk")) return 3;
    if (browserLanguage.startsWith("zh-cn") || browserLanguage.startsWith("zh-sg")) return 3;
    return 2;
  }

  function getPrintableChar(codePoint) {
    const char = String.fromCodePoint(codePoint);
    return /[\p{L}\p{N}\p{P}\p{S}]/u.test(char) ? char : "";
  }

  function formatCodePoint(codePoint) {
    return codePoint.toString(16).toUpperCase().padStart(4, "0");
  }

  function parseUSlotId(slotId) {
    const match = /^u:(\d+)$/.exec(String(slotId || ""));
    return match ? Number(match[1]) : 0;
  }

  function getRequiredUSlotCount() {
    const selectedCodePoint = parseUSlotId(state.activeSlotIdByMode[U_MODE]);
    let maxCodePoint = Math.max(DEFAULT_U_SLOT_COUNT, selectedCodePoint);
    state.glyphsByMode[U_MODE].forEach((_, slotId) => {
      maxCodePoint = Math.max(maxCodePoint, parseUSlotId(slotId));
    });
    return Math.ceil(maxCodePoint / U_SLOT_PAGE_SIZE) * U_SLOT_PAGE_SIZE;
  }

  function ensureUSlotCapacity(requiredCodePoint) {
    const minimumCount = Math.max(requiredCodePoint, getRequiredUSlotCount());
    const nextCount = Math.ceil(minimumCount / U_SLOT_PAGE_SIZE) * U_SLOT_PAGE_SIZE;
    if (nextCount > state.uSlotCount) {
      state.uSlotCount = nextCount;
    }
  }

  function buildKeySlots() {
    return KEY_CHARSET.map((char) => ({
      id: `key:${char}`,
      label: char,
      shortLabel: char,
      codePoint: char.codePointAt(0),
      codeLabel: `U+${formatCodePoint(char.codePointAt(0))}`
    }));
  }

  function buildUSlots(count) {
    return Array.from({ length: count }, (_, slotIndex) => {
      const codePoint = slotIndex + 1;
      return {
        id: `u:${codePoint}`,
        label: t("slot_label_u", { code: formatCodePoint(codePoint) }),
        shortLabel: getPrintableChar(codePoint) || t("slot_short_u", { index: codePoint }),
        codePoint,
        codeLabel: `U+${formatCodePoint(codePoint)}`
      };
    });
  }

  function getActiveSlots() {
    if (state.mode === U_MODE) {
      ensureUSlotCapacity(parseUSlotId(state.activeSlotIdByMode[U_MODE]));
      return buildUSlots(state.uSlotCount);
    }
    return buildKeySlots();
  }

  function getGlyphMap() {
    return state.glyphsByMode[state.mode];
  }

  function getActiveSlot() {
    return getActiveSlots().find((slot) => slot.id === state.activeSlotIdByMode[state.mode]) || getActiveSlots()[0];
  }

  function setDocumentStrings() {
    document.title = t("app_title");
    document.documentElement.lang = state.languageNumber === 1 ? "ja" : state.languageNumber === 3 ? "zh-Hant" : "en";
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    els.charGrid.setAttribute("aria-label", t("slot_aria_label"));
  }

  function populateLanguageSelect() {
    els.languageSelect.innerHTML = "";
    state.languages.forEach((language) => {
      const option = document.createElement("option");
      option.value = language.Number;
      option.textContent = language.language;
      if (Number(language.Number) === state.languageNumber) {
        option.selected = true;
      }
      els.languageSelect.appendChild(option);
    });
  }

  function populateModeSelect() {
    els.modeSelect.innerHTML = "";
    [
      { value: KEY_MODE, key: "mode_key" },
      { value: U_MODE, key: "mode_u" }
    ].forEach((mode) => {
      const option = document.createElement("option");
      option.value = mode.value;
      option.textContent = t(mode.key);
      if (mode.value === state.mode) {
        option.selected = true;
      }
      els.modeSelect.appendChild(option);
    });
  }

  function drawPreview(targetCanvas, source) {
    const ctx = targetCanvas.getContext("2d");
    configurePixelatedContext(ctx);
    ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    if (!source) return;
    const scale = Math.min(targetCanvas.width / source.width, targetCanvas.height / source.height);
    const drawWidth = source.width * scale;
    const drawHeight = source.height * scale;
    const drawX = (targetCanvas.width - drawWidth) / 2;
    const drawY = (targetCanvas.height - drawHeight) / 2;
    ctx.drawImage(source, drawX, drawY, drawWidth, drawHeight);
  }

  function getCornerAverage(data, width, height, sampleSize) {
    const points = [
      [0, 0],
      [Math.max(0, width - sampleSize), 0],
      [0, Math.max(0, height - sampleSize)],
      [Math.max(0, width - sampleSize), Math.max(0, height - sampleSize)]
    ];
    let totalR = 0;
    let totalG = 0;
    let totalB = 0;
    let count = 0;

    points.forEach(([startX, startY]) => {
      for (let y = startY; y < Math.min(height, startY + sampleSize); y += 1) {
        for (let x = startX; x < Math.min(width, startX + sampleSize); x += 1) {
          const index = ((y * width) + x) * 4;
          totalR += data[index];
          totalG += data[index + 1];
          totalB += data[index + 2];
          count += 1;
        }
      }
    });

    return {
      r: totalR / Math.max(1, count),
      g: totalG / Math.max(1, count),
      b: totalB / Math.max(1, count)
    };
  }

  function findOpaqueBounds(data, width, height) {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const alpha = data[((y * width) + x) * 4 + 3];
        if (alpha < 10) continue;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }

    if (maxX < minX || maxY < minY) return null;
    return {
      x: minX,
      y: minY,
      width: (maxX - minX) + 1,
      height: (maxY - minY) + 1
    };
  }

  function erodeAlphaMask(data, width, height, passes) {
    const iterations = Math.max(0, passes | 0);
    for (let pass = 0; pass < iterations; pass += 1) {
      const next = new Uint8ClampedArray(data);
      for (let y = 1; y < height - 1; y += 1) {
        for (let x = 1; x < width - 1; x += 1) {
          const index = ((y * width) + x) * 4;
          if (data[index + 3] === 0) continue;
          let emptyNeighbors = 0;
          for (let dy = -1; dy <= 1; dy += 1) {
            for (let dx = -1; dx <= 1; dx += 1) {
              if (dx === 0 && dy === 0) continue;
              const neighborIndex = ((((y + dy) * width) + (x + dx)) * 4) + 3;
              if (data[neighborIndex] === 0) {
                emptyNeighbors += 1;
              }
            }
          }
          if (emptyNeighbors >= 3) {
            next[index + 3] = 0;
          }
        }
      }
      data.set(next);
    }
  }

  function getOtsuThreshold(values) {
    const histogram = new Array(256).fill(0);
    for (let i = 0; i < values.length; i += 1) {
      histogram[values[i]] += 1;
    }

    const total = values.length;
    let sum = 0;
    for (let i = 0; i < 256; i += 1) {
      sum += i * histogram[i];
    }

    let sumBackground = 0;
    let weightBackground = 0;
    let bestVariance = -1;
    let bestThreshold = 128;

    for (let threshold = 0; threshold < 256; threshold += 1) {
      weightBackground += histogram[threshold];
      if (weightBackground === 0) continue;
      const weightForeground = total - weightBackground;
      if (weightForeground === 0) break;
      sumBackground += threshold * histogram[threshold];
      const meanBackground = sumBackground / weightBackground;
      const meanForeground = (sum - sumBackground) / weightForeground;
      const betweenVariance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
      if (betweenVariance > bestVariance) {
        bestVariance = betweenVariance;
        bestThreshold = threshold;
      }
    }

    return bestThreshold;
  }

  function normalizeImage(image) {
    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = image.width;
    sourceCanvas.height = image.height;
    const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    sourceCtx.drawImage(image, 0, 0);

    const imageData = sourceCtx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
    const data = imageData.data;
    const corner = getCornerAverage(data, imageData.width, imageData.height, Math.max(2, Math.floor(Math.min(imageData.width, imageData.height) * 0.04)));
    let hasTransparency = false;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 250) {
        hasTransparency = true;
        break;
      }
    }

    const scores = new Uint8Array(imageData.width * imageData.height);
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i];
      const green = data[i + 1];
      const blue = data[i + 2];
      const alpha = data[i + 3];
      const distance = (
        Math.abs(red - corner.r) +
        Math.abs(green - corner.g) +
        Math.abs(blue - corner.b)
      ) / 3;
      const baseScore = hasTransparency ? alpha : distance;
      const score = state.invert ? 255 - baseScore : baseScore;
      scores[i / 4] = clamp(Math.round(score), 0, 255);
    }

    const autoThreshold = getOtsuThreshold(scores);
    const effectiveThreshold = clamp(autoThreshold + state.thresholdBias, 1, 254);

    for (let i = 0; i < data.length; i += 4) {
      const keep = scores[i / 4] >= effectiveThreshold;
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = keep ? 255 : 0;
    }

    erodeAlphaMask(data, imageData.width, imageData.height, 1);

    sourceCtx.putImageData(imageData, 0, 0);
    const bounds = findOpaqueBounds(data, imageData.width, imageData.height);
    if (!bounds) return null;

    const glyphCanvas = createCanvas(state.glyphResolution);
    const glyphCtx = glyphCanvas.getContext("2d");
    configurePixelatedContext(glyphCtx);
    const longestEdge = Math.max(bounds.width, bounds.height);
    const squareEdge = Math.max(4, Math.ceil(longestEdge * (1 + (state.paddingRatio * 2))));
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = squareEdge;
    cropCanvas.height = squareEdge;
    const cropCtx = cropCanvas.getContext("2d");
    configurePixelatedContext(cropCtx);
    cropCtx.drawImage(
      sourceCanvas,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      (squareEdge - bounds.width) / 2,
      (squareEdge - bounds.height) / 2,
      bounds.width,
      bounds.height
    );
    glyphCtx.drawImage(cropCanvas, 0, 0, glyphCanvas.width, glyphCanvas.height);
    glyphCanvas.dataset.autoThreshold = String(autoThreshold);
    glyphCanvas.dataset.effectiveThreshold = String(effectiveThreshold);
    return glyphCanvas;
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || (!/^image\/(png|jpeg)$/.test(file.type) && !/\.(png|jpe?g)$/i.test(file.name || ""))) {
        reject(new Error(t("error_file_type")));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(t("error_file_read")));
      reader.onload = () => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(t("error_file_decode")));
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function applyLoadedImage(file) {
    const image = await loadImageFile(file);
    state.sourceImage = image;
    state.sourceName = file.name || "clipboard-image.png";
    drawPreview(els.sourceCanvas, image);
    state.processedCanvas = normalizeImage(image);
    drawPreview(els.processedCanvas, state.processedCanvas);
    if (!state.processedCanvas) {
      setStatusByKey("status_detect_failed");
      return;
    }
    setStatusByKey("status_loaded", {
      name: state.sourceName,
      auto: state.processedCanvas.dataset.autoThreshold,
      effective: state.processedCanvas.dataset.effectiveThreshold
    });
  }

  function updateCounters() {
    els.countText.textContent = t("registered_count", {
      count: getGlyphMap().size,
      total: getActiveSlots().length
    });
  }

  function selectSlot(slotId) {
    state.activeSlotIdByMode[state.mode] = slotId;
    const slot = getActiveSlot();
    els.activeCharLabel.textContent = t("active_target_label", { label: slot.label });
    Array.from(els.charGrid.children).forEach((button) => {
      button.classList.toggle("is-active", button.dataset.slotId === slotId);
    });
  }

  function ensureNextUSlot(currentIndex) {
    if (state.mode !== U_MODE) return;
    if (currentIndex < state.uSlotCount - 1) return;
    state.uSlotCount += U_SLOT_PAGE_SIZE;
    buildCharGrid();
  }

  function nextSlot(slotId) {
    const slots = getActiveSlots();
    const currentIndex = slots.findIndex((slot) => slot.id === slotId);
    if (currentIndex === -1) return;
    ensureNextUSlot(currentIndex);
    const nextSlots = getActiveSlots();
    selectSlot(nextSlots[Math.min(nextSlots.length - 1, currentIndex + 1)].id);
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function canvasToBlob(canvas, mimeType, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
  }

  function clonePathCommands(commands) {
    return (commands || []).map((command) => ({ ...command }));
  }

  function refreshCharGrid() {
    const glyphMap = getGlyphMap();
    Array.from(els.charGrid.children).forEach((button) => {
      const slotId = button.dataset.slotId;
      const preview = button.querySelector("canvas");
      clearCanvas(preview);
      if (glyphMap.has(slotId)) {
        preview.getContext("2d").drawImage(glyphMap.get(slotId).canvas, 0, 0, preview.width, preview.height);
      }
      button.classList.toggle("is-filled", glyphMap.has(slotId));
    });
    updateCounters();
  }

  function registerCurrentGlyph() {
    if (!state.processedCanvas) {
      setStatusByKey("status_process_first");
      return;
    }
    const slot = getActiveSlot();
    const stored = createCanvas(state.glyphResolution);
    stored.getContext("2d").drawImage(state.processedCanvas, 0, 0);
    let pathCommands = null;
    setStatusByKey("status_tracing", { label: slot.label });
    try {
      const tracedPath = buildGlyphPath(stored);
      pathCommands = clonePathCommands(tracedPath.commands);
    } catch (error) {
      console.error("Glyph tracing failed during registration.", error);
    }
    getGlyphMap().set(slot.id, {
      canvas: stored,
      width: stored.width,
      height: stored.height,
      traceGrid: state.traceGrid,
      pathCommands,
      codePoint: slot.codePoint,
      label: slot.label
    });
    refreshCharGrid();
    setStatusByKey(pathCommands ? "status_registered_cached" : "status_registered_uncached", { label: slot.label });
    nextSlot(slot.id);
  }

  function buildGlyphSheetCanvas() {
    const slots = getActiveSlots();
    const columns = 6;
    const cellSize = 180;
    const rows = Math.ceil(slots.length / columns);
    const canvas = document.createElement("canvas");
    canvas.width = columns * cellSize;
    canvas.height = rows * cellSize;
    const ctx = canvas.getContext("2d");
    const glyphMap = getGlyphMap();
    ctx.fillStyle = "#fff9f1";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#d5c0a6";
    ctx.fillStyle = "#31271f";
    ctx.textAlign = "center";
    ctx.font = "16px 'Yu Gothic UI'";

    slots.forEach((slot, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const x = col * cellSize;
      const y = row * cellSize;
      ctx.strokeRect(x + 6, y + 6, cellSize - 12, cellSize - 12);
      ctx.fillText(slot.shortLabel, x + cellSize / 2, y + 24);
      const glyph = glyphMap.get(slot.id);
      if (glyph) {
        ctx.drawImage(glyph.canvas, x + 28, y + 36, cellSize - 56, cellSize - 56);
      }
      ctx.fillStyle = "#6c6255";
      ctx.fillText(slot.codeLabel, x + cellSize / 2, y + cellSize - 18);
      ctx.fillStyle = "#31271f";
    });

    return canvas;
  }

  function buildKeyboardCanvas() {
    const keyWidth = 110;
    const keyHeight = 96;
    const columnGap = 14;
    const rowGap = 14;
    const outerPaddingX = 30;
    const outerPaddingY = 30;
    const sectionGap = 84;
    const canvas = document.createElement("canvas");
    const maxCols = 10;
    const baseWidth = (keyWidth * maxCols) + (columnGap * (maxCols - 1));
    const totalHeight = (keyHeight * KEYBOARD_ROWS.length) + (rowGap * (KEYBOARD_ROWS.length - 1)) + sectionGap;
    canvas.width = baseWidth + (outerPaddingX * 2);
    canvas.height = totalHeight + (outerPaddingY * 2);
    const ctx = canvas.getContext("2d");
    const glyphMap = getGlyphMap();
    ctx.fillStyle = "#f8efe2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let currentY = outerPaddingY;
    KEYBOARD_ROWS.forEach((row, rowIndex) => {
      const rowWidth = (row.length * keyWidth) + ((row.length - 1) * columnGap);
      const startX = (canvas.width - rowWidth) / 2;
      const y = currentY;
      row.forEach((char, colIndex) => {
        const x = startX + (colIndex * (keyWidth + columnGap));
        ctx.fillStyle = "#fffdf9";
        ctx.strokeStyle = "#cfb496";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, keyWidth, keyHeight, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#624834";
        ctx.font = "bold 20px 'Yu Gothic UI'";
        ctx.fillText(char, x + 14, y + 26);
        const glyph = glyphMap.get(`key:${char}`);
        if (glyph) {
          ctx.drawImage(glyph.canvas, x + 24, y + 24, 58, 58);
        }
      });

      currentY += keyHeight + rowGap;
      if (rowIndex === 3) {
        currentY += sectionGap;
      }
    });

    return canvas;
  }

  function escapeHtml(text) {
    return String(text)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll("\"", "&quot;");
  }

  function buildMappingHtml() {
    const slots = getActiveSlots();
    const rows = slots.map((slot) => {
      const glyph = getGlyphMap().get(slot.id);
      const imageHtml = glyph ? `<img src="${glyph.canvas.toDataURL("image/png")}" width="48" height="48" alt="${escapeHtml(slot.label)}">` : "";
      return `<tr><td>${escapeHtml(slot.label)}</td><td>${slot.codeLabel}</td><td>${imageHtml}</td></tr>`;
    }).join("");

    return `<!doctype html>
<html lang="${escapeHtml(document.documentElement.lang)}">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(els.fontFamilyInput.value || "OutlineFontMakerOutput")} ${escapeHtml(t("mapping_title_suffix"))}</title>
  <style>
    body { font-family: "Yu Gothic UI", sans-serif; padding: 24px; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #c7b190; padding: 8px 10px; text-align: center; }
    th { background: #efe0c7; }
  </style>
</head>
<body>
  <h1>${escapeHtml(els.fontFamilyInput.value || "OutlineFontMakerOutput")} ${escapeHtml(t("mapping_title_suffix"))}</h1>
  <p>${escapeHtml(t("mapping_description"))}</p>
  <table>
    <thead><tr><th>${escapeHtml(t("mapping_header_label"))}</th><th>${escapeHtml(t("mapping_header_code"))}</th><th>${escapeHtml(t("mapping_header_image"))}</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
  }

  function createTraceCanvas(maskCanvas) {
    const canvas = document.createElement("canvas");
    canvas.width = maskCanvas.width;
    canvas.height = maskCanvas.height;
    const ctx = canvas.getContext("2d");
    configurePixelatedContext(ctx);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(maskCanvas, 0, 0);
    return canvas;
  }

  function buildGlyphPath(canvas) {
    const detailFactor = state.traceGrid / 64;
    const traced = window.Potrace.traceCanvas(createTraceCanvas(canvas), {
      turnpolicy: "minority",
      turdsize: detailFactor >= 1.5 ? 1 : 2,
      optcurve: true,
      alphamax: 1,
      opttolerance: 0.24 / detailFactor
    });

    const path = new opentype.Path();
    const left = 70;
    const top = 860;
    const drawSize = 760;
    const scaleX = drawSize / canvas.width;
    const scaleY = drawSize / canvas.height;

    traced.forEach((entry) => {
      const curve = entry.curve;
      const start = curve.c[(curve.n - 1) * 3 + 2];
      path.moveTo(left + (start.x * scaleX), top - (start.y * scaleY));
      for (let i = 0; i < curve.n; i += 1) {
        if (curve.tag[i] === "CURVE") {
          const c1 = curve.c[i * 3 + 0];
          const c2 = curve.c[i * 3 + 1];
          const end = curve.c[i * 3 + 2];
          path.curveTo(
            left + (c1.x * scaleX), top - (c1.y * scaleY),
            left + (c2.x * scaleX), top - (c2.y * scaleY),
            left + (end.x * scaleX), top - (end.y * scaleY)
          );
        } else {
          const p1 = curve.c[i * 3 + 1];
          const p2 = curve.c[i * 3 + 2];
          path.lineTo(left + (p1.x * scaleX), top - (p1.y * scaleY));
          path.lineTo(left + (p2.x * scaleX), top - (p2.y * scaleY));
        }
      }
      path.close();
    });

    return path;
  }

  function buildNotdefGlyph() {
    const path = new opentype.Path();
    path.moveTo(100, 0);
    path.lineTo(800, 0);
    path.lineTo(800, 900);
    path.lineTo(100, 900);
    path.close();
    path.moveTo(220, 120);
    path.lineTo(680, 120);
    path.lineTo(680, 780);
    path.lineTo(220, 780);
    path.close();
    return new opentype.Glyph({
      name: ".notdef",
      unicode: 0,
      advanceWidth: 900,
      path
    });
  }

  function buildFont() {
    const glyphs = [buildNotdefGlyph()];
    const glyphMap = getGlyphMap();

    getActiveSlots().forEach((slot) => {
      const glyphEntry = glyphMap.get(slot.id);
      let path = new opentype.Path();
      if (glyphEntry?.canvas) {
        if (!glyphEntry.pathCommands || glyphEntry.traceGrid !== state.traceGrid) {
          try {
            const retraced = buildGlyphPath(glyphEntry.canvas);
            glyphEntry.pathCommands = clonePathCommands(retraced.commands);
            glyphEntry.traceGrid = state.traceGrid;
          } catch (error) {
            console.error(`Glyph tracing failed for ${slot.label}.`, error);
            glyphEntry.pathCommands = [];
          }
        }
        path.commands = clonePathCommands(glyphEntry.pathCommands);
      }
      glyphs.push(new opentype.Glyph({
        name: `uni${formatCodePoint(slot.codePoint)}`,
        unicode: slot.codePoint,
        advanceWidth: 900,
        path
      }));
    });

    return new opentype.Font({
      familyName: els.fontFamilyInput.value.trim() || "OutlineFontMakerOutput",
      styleName: els.fontStyleInput.value.trim() || "Regular",
      unitsPerEm: 1000,
      ascender: 900,
      descender: -100,
      glyphs
    });
  }

  async function downloadGlyphSheet() {
    const blob = await canvasToBlob(buildGlyphSheetCanvas(), "image/png");
    if (blob) downloadBlob(blob, `${els.fontFamilyInput.value || "outline-font"}_${state.mode}-glyph-sheet.png`);
  }

  async function downloadKeyboardLayout() {
    if (state.mode !== KEY_MODE) {
      setStatusByKey("keyboard_disabled_in_u");
      return;
    }
    const blob = await canvasToBlob(buildKeyboardCanvas(), "image/jpeg", 0.92);
    if (blob) downloadBlob(blob, `${els.fontFamilyInput.value || "outline-font"}_keyboard-layout.jpg`);
  }

  function downloadMappingHtml() {
    downloadBlob(
      new Blob([buildMappingHtml()], { type: "text/html;charset=utf-8" }),
      `${els.fontFamilyInput.value || "outline-font"}_${state.mode}-mapping.html`
    );
  }

  function downloadTtf() {
    if (!getGlyphMap().size) {
      setStatusByKey("status_need_glyph");
      return;
    }
    setStatusByKey("status_building_font");
    const font = buildFont();
    downloadBlob(
      new Blob([font.toArrayBuffer()], { type: "font/otf" }),
      `${els.fontFamilyInput.value || "outline-font"}_${state.mode}.otf`
    );
    setStatusByKey("status_otf_exported");
  }

  function downloadWoff2Helper() {
    downloadBlob(
      new Blob([TTF_HELPER_SCRIPT], { type: "text/plain;charset=utf-8" }),
      "convert_font_to_ttf.ps1"
    );
    setStatusByKey("status_helper_downloaded");
  }

  function buildCharGrid() {
    const slots = getActiveSlots();
    els.charGrid.innerHTML = "";
    slots.forEach((slot) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "char-slot";
      button.dataset.slotId = slot.id;
      button.innerHTML = `<strong class="slot-label">${escapeHtml(slot.shortLabel)}</strong><canvas width="38" height="38"></canvas><span class="slot-code">${escapeHtml(slot.codeLabel)}</span>`;
      button.addEventListener("click", () => selectSlot(slot.id));
      els.charGrid.appendChild(button);
    });
    selectSlot(state.activeSlotIdByMode[state.mode] || slots[0].id);
    refreshCharGrid();
  }

  function syncLanguage() {
    setDocumentStrings();
    populateLanguageSelect();
    populateModeSelect();
    buildCharGrid();
    updateModeUI();
    setStatusByKey(state.lastStatusKey || "status_ready", state.lastStatusVars);
    updateCounters();
  }

  function updateModeUI() {
    els.downloadKeyboardButton.disabled = state.mode !== KEY_MODE;
    if (!state.activeSlotIdByMode[state.mode]) {
      state.activeSlotIdByMode[state.mode] = getActiveSlots()[0].id;
    }
    selectSlot(state.activeSlotIdByMode[state.mode]);
    refreshCharGrid();
  }

  function bindEvents() {
    els.fileInput.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        await applyLoadedImage(file);
      } catch (error) {
        els.statusText.textContent = error.message;
      } finally {
        event.target.value = "";
      }
    });

    els.processButton.addEventListener("click", () => {
      if (!state.sourceImage) {
        setStatusByKey("error_load_first");
        return;
      }
      state.processedCanvas = normalizeImage(state.sourceImage);
      drawPreview(els.processedCanvas, state.processedCanvas);
      setStatusByKey(
        state.processedCanvas ? "status_reprocessed" : "status_detect_failed",
        state.processedCanvas
          ? {
              auto: state.processedCanvas.dataset.autoThreshold,
              effective: state.processedCanvas.dataset.effectiveThreshold
            }
          : undefined
      );
    });

    els.thresholdRange.addEventListener("input", () => {
      state.thresholdBias = Number(els.thresholdRange.value);
      els.thresholdValue.textContent = String(state.thresholdBias);
    });

    els.paddingRange.addEventListener("input", () => {
      state.paddingRatio = Number(els.paddingRange.value) / 100;
      els.paddingValue.textContent = `${els.paddingRange.value}%`;
    });

    els.glyphResolutionSelect.addEventListener("change", () => {
      state.glyphResolution = Number(els.glyphResolutionSelect.value);
    });

    els.traceGridSelect.addEventListener("change", () => {
      state.traceGrid = Number(els.traceGridSelect.value);
    });

    els.invertToggle.addEventListener("change", () => {
      state.invert = els.invertToggle.checked;
    });

    els.languageSelect.addEventListener("change", () => {
      state.languageNumber = Number(els.languageSelect.value);
      syncLanguage();
    });

    els.modeSelect.addEventListener("change", () => {
      state.mode = els.modeSelect.value;
      buildCharGrid();
      updateModeUI();
    });

    els.registerButton.addEventListener("click", registerCurrentGlyph);

    els.clearButton.addEventListener("click", () => {
      const slot = getActiveSlot();
      getGlyphMap().delete(slot.id);
      refreshCharGrid();
      setStatusByKey("status_removed", { label: slot.label });
    });

    els.clearAllButton.addEventListener("click", () => {
      getGlyphMap().clear();
      refreshCharGrid();
      setStatusByKey("status_cleared_all");
    });

    ["dragenter", "dragover"].forEach((type) => {
      els.dropZone.addEventListener(type, (event) => {
        event.preventDefault();
        els.dropZone.classList.add("is-active");
      });
    });

    ["dragleave", "drop"].forEach((type) => {
      els.dropZone.addEventListener(type, (event) => {
        event.preventDefault();
        els.dropZone.classList.remove("is-active");
      });
    });

    els.dropZone.addEventListener("drop", async (event) => {
      const file = Array.from(event.dataTransfer?.files || [])[0];
      if (!file) return;
      try {
        await applyLoadedImage(file);
      } catch (error) {
        els.statusText.textContent = error.message;
      }
    });

    els.dropZone.addEventListener("click", () => els.fileInput.click());

    window.addEventListener("paste", async (event) => {
      const item = Array.from(event.clipboardData?.items || []).find((entry) => entry.type.startsWith("image/"));
      if (!item) return;
      const file = item.getAsFile();
      if (!file) return;
      try {
        await applyLoadedImage(file);
      } catch (error) {
        els.statusText.textContent = error.message;
      }
    });

    els.downloadGlyphSheetButton.addEventListener("click", downloadGlyphSheet);
    els.downloadKeyboardButton.addEventListener("click", downloadKeyboardLayout);
    els.downloadMappingButton.addEventListener("click", downloadMappingHtml);
    els.downloadTtfButton.addEventListener("click", downloadTtf);
    els.downloadWoff2HelperButton.addEventListener("click", downloadWoff2Helper);
  }

  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    try {
      await navigator.serviceWorker.register("./service-worker.js");
    } catch (error) {
      console.error("Service worker registration failed.", error);
    }
  }

  async function boot() {
    await loadCsvResources();
    state.languageNumber = detectInitialLanguageNumber();
    bindEvents();
    syncLanguage();
    drawPreview(els.sourceCanvas, null);
    drawPreview(els.processedCanvas, null);
    setStatusByKey("status_ready");
    updateCounters();
    await registerServiceWorker();
  }

  boot().catch((error) => {
    console.error("Application boot failed.", error);
  });
})();
