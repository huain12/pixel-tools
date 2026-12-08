/* Pixel Tools Hub — shared AI background-segmentation helper.
 *
 * Used by the four Background Editing tools that need AI segmentation:
 *   tools/background-remover.html
 *   tools/add-background.html
 *   tools/background-blur.html
 *   tools/background-color-changer.html
 *
 * Library: @imgly/background-removal 1.7.0 (see AI-REMOVAL-NOTES.md).
 * The library is loaded from the jsDelivr CDN (+esm bundle, which already
 * includes onnxruntime-web) only when the user picks a photo (warm-up) or
 * taps the process button. Model weights + WASM runtime download from the
 * IMG.LY CDN (staticimgly.com) on first use.
 * USER IMAGES NEVER LEAVE THE BROWSER: segmentation runs locally via
 * ONNX Runtime Web (WebAssembly). No upload, no backend, no API key.
 *
 * First-run size (verified 2026-12-09 against resources.json):
 *   isnet_quint8 model 44,348,940 B + WASM runtime 11,819,815 B +
 *   runtime glue 25,539 B = 56,194,294 B of model/runtime files,
 *   plus ~0.5 MB of library JS and resources.json — about 57 MB total.
 * The library's progress callback fires once per finished 4 MB chunk and
 * once per asset, so on a slow connection minutes can pass between
 * updates. This helper therefore (a) maps the callback onto one monotone
 * byte-based progress scale, (b) ticks an elapsed-time clock every second
 * so the user can always see the tool is alive, and (c) never lets the
 * percentage go backwards or labels compute steps as "downloading".
 */

export const IMGLY_VERSION = "1.7.0";
export const IMGLY_ESM_URL =
  "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm";
export const RESOURCES_URL =
  "https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/resources.json";
/* Quantized ISNet model: good quality for portraits and product photos.
 * (isnet_fp16 = 84 MB, isnet = 168 MB.) */
export const MODEL = "isnet_quint8";
/* Images larger than this on their longest side are downscaled before
 * segmentation (disclosed on every tool page). */
export const MAX_SIDE = 2000;
export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

/* Per-asset byte sizes from resources.json (verified 2026-12-09).
 * Keys match the progress-callback asset names (key "fetch:<name>").
 * Fallback when resources.json cannot be fetched. */
export const KNOWN_ASSET_BYTES = {
  "/models/isnet_quint8": 44348940,
  "/onnxruntime-web/ort-wasm-simd-threaded.wasm": 11819815,
  "/onnxruntime-web/ort-wasm-simd-threaded.mjs": 25539,
};
export const KNOWN_TOTAL_BYTES = 56194294; // model + runtime files only
/* Whole first-run payload including library JS + resources.json. */
export const FIRST_RUN_BYTES = 56695811;
export const FIRST_RUN_MB = 57;

let cachedRemoveBackground = null;

/** True when this browser can run the ONNX WebAssembly runtime. */
export function isSupported() {
  return typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
}

/** Returns an error message string for a bad file, or null when it is OK. */
export function validateImageFile(file) {
  if (!file) return "Please choose an image first.";
  if (ACCEPTED_TYPES.indexOf(file.type) === -1) {
    return "That file type is not supported. Please use a JPG, PNG or WebP image.";
  }
  if (file.size > MAX_FILE_BYTES) {
    return "That image is larger than 20 MB. Please use a smaller image.";
  }
  if (file.size === 0) return "That file looks empty. Please choose another image.";
  return null;
}

export function formatBytes(n) {
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}

/** Whole megabytes (decimal MB, 0 decimals) — used in progress labels. */
export function formatMB(n) {
  return Math.round(n / 1000000);
}

export function loadImageFromBlob(blob) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image file. It may be damaged."));
    };
    img.src = url;
  });
}

/** Downscale an image so its longest side is at most maxSide. Returns a canvas. */
export function downscaleImage(img, maxSide) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, cw, ch);
  return canvas;
}

export function canvasToBlob(canvas, type) {
  return new Promise(function (resolve, reject) {
    canvas.toBlob(function (b) {
      if (b) resolve(b);
      else reject(new Error("Could not encode the image."));
    }, type || "image/png");
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
}

/** Draw an image cover-fitting a w x h box (used for replacement backgrounds). */
export function drawCover(ctx, img, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const s = Math.max(w / iw, h / ih);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Load the imgly library (once, cached) and return its removeBackground fn. */
export async function loadRemoveBackground() {
  if (cachedRemoveBackground) return cachedRemoveBackground;
  let mod;
  try {
    mod = await import(IMGLY_ESM_URL);
  } catch (e) {
    throw new Error(
      "Could not load the background-removal library from the CDN. " +
      "Please check your internet connection and try again. (" + (e && e.message ? e.message : "network error") + ")"
    );
  }
  let fn = null;
  if (mod && typeof mod.removeBackground === "function") fn = mod.removeBackground;
  else if (typeof mod.default === "function") fn = mod.default;
  else if (mod && mod.default && typeof mod.default.removeBackground === "function") fn = mod.default.removeBackground;
  if (typeof fn !== "function") {
    throw new Error("The background-removal library loaded but did not provide a removeBackground function.");
  }
  cachedRemoveBackground = fn;
  return fn;
}

/** Start loading the library JS early (call when the user picks a photo).
 * Fire-and-forget: errors are swallowed — the real load in segmentImage()
 * will surface them if the CDN is genuinely unreachable. */
export function warmUpLibrary() {
  loadRemoveBackground().catch(function () { /* retried on process tap */ });
}

/** Fetch resources.json and return { assetName: bytes } for the three
 * assets this tool downloads. Falls back to KNOWN_ASSET_BYTES on any
 * failure (the numbers are version-pinned, so the fallback stays right). */
export async function fetchAssetSizes() {
  try {
    const res = await fetch(RESOURCES_URL);
    if (!res.ok) return null;
    const data = await res.json();
    const out = {};
    const wanted = [
      "/models/isnet_quint8",
      "/onnxruntime-web/ort-wasm-simd-threaded.wasm",
      "/onnxruntime-web/ort-wasm-simd-threaded.mjs",
    ];
    wanted.forEach(function (name) {
      let entry = data && data[name];
      if (!entry && data) {
        // Tolerate a different key shape: match by trailing name.
        Object.keys(data).forEach(function (k) {
          if (k.slice(-name.length) === name) entry = data[k];
        });
      }
      if (entry && typeof entry.size === "number" && entry.size > 0) out[name] = entry.size;
    });
    if (Object.keys(out).length === wanted.length) return out;
    return null;
  } catch (e) {
    return null;
  }
}

/**
 * Segment one image file. Returns:
 *   { cutoutBlob, cutoutImg, cutoutCanvas, width, height,
 *     origImg, origCanvas, wasDownscaled }
 * cutoutCanvas holds the RGBA cutout pixels (alpha = segmentation mask),
 * so sibling tools can composite new backgrounds without re-running the AI.
 * onProgress(label, percent) is called with human-readable progress.
 *
 * Progress model (percent never goes backwards):
 *    0–4%  reading the image
 *    5–10% loading the library JS
 *   11–84% downloading model + runtime (byte-accurate, X MB of 56 MB)
 *   85–97% running the AI on your photo ("Removing background…")
 *   98–100% finishing up
 * The label always ends with a ticking elapsed clock ("· 1:05 elapsed"),
 * re-emitted every second, so the user can see the tool is alive even
 * while a 4 MB chunk is still in flight on a slow connection.
 */
export async function segmentImage(file, onProgress) {
  const err = validateImageFile(file);
  if (err) throw new Error(err);
  if (!isSupported()) {
    throw new Error(
      "Your browser does not support WebAssembly, which this tool needs. " +
      "Please use a recent version of Chrome, Edge, Firefox or Safari."
    );
  }

  const t0 = Date.now();
  let shownPct = 0;
  let baseLabel = "";
  let clockTimer = null;

  function elapsedText() {
    const s = Math.floor((Date.now() - t0) / 1000);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return (m > 0 ? m + ":" : "0:") + (sec < 10 ? "0" : "") + sec;
  }
  function emit() {
    if (typeof onProgress === "function") {
      onProgress(baseLabel + " · " + elapsedText() + " elapsed", shownPct);
    }
  }
  function report(label, pct) {
    if (typeof label === "string" && label) baseLabel = label;
    // Monotone: the bar only ever moves forward.
    pct = Math.max(shownPct, Math.min(100, Math.round(pct || 0)));
    shownPct = pct;
    emit();
  }
  function startClock() {
    stopClock();
    clockTimer = setInterval(emit, 1000);
  }
  function stopClock() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  }

  try {
    startClock();
    report("Reading your image…", 3);
    const origImg = await loadImageFromBlob(file);
    const origCanvas = document.createElement("canvas");
    origCanvas.width = origImg.naturalWidth;
    origCanvas.height = origImg.naturalHeight;
    // willReadFrequently: this canvas is read back for stats/corner checks.
    origCanvas.getContext("2d", { willReadFrequently: true }).drawImage(origImg, 0, 0);

    const workCanvas = downscaleImage(origImg, MAX_SIDE);
    const wasDownscaled =
      workCanvas.width !== origImg.naturalWidth || workCanvas.height !== origImg.naturalHeight;
    const workBlob = await canvasToBlob(workCanvas, "image/png");

    // Library JS import + resources.json in parallel. The import can take
    // seconds on a slow connection, so nudge the bar while it is in flight
    // instead of leaving it frozen.
    let libPct = 5;
    const libTimer = setInterval(function () {
      if (libPct < 9) { libPct += 1; report("Loading the AI library…", libPct); }
    }, 1500);
    let removeBackground;
    let assetBytes = null;
    try {
      const results = await Promise.all([
        loadRemoveBackground(),
        fetchAssetSizes(),
      ]);
      removeBackground = results[0];
      assetBytes = results[1];
    } finally {
      clearInterval(libTimer);
    }
    report("Loading the AI library…", 10);

    const totals = assetBytes || KNOWN_ASSET_BYTES;
    let grandTotal = 0;
    Object.keys(totals).forEach(function (k) { grandTotal += totals[k]; });
    if (!(grandTotal > 0)) grandTotal = KNOWN_TOTAL_BYTES;
    const totalMB = formatMB(grandTotal);

    // The library's progress callback fires once per finished 4 MB chunk,
    // per asset, with cumulative bytes inside that asset only
    // ("fetch:<asset>", currentBytes, assetBytes) — and then compute steps
    // ("compute:decode" 0/4 … "compute:encode" 4/4). Map both onto one
    // monotone byte/step scale; never show a compute step as "downloading".
    const seen = {}; // asset name -> latest cumulative bytes reported
    let downloaded = 0;
    report("Downloading AI model… 0 MB of " + totalMB + " MB", 11);
    let cutoutBlob;
    try {
      cutoutBlob = await removeBackground(workBlob, {
        model: MODEL,
        device: "cpu",
        output: { format: "image/png", quality: 1 },
        // Version-pinned immutable resources: reuse the browser cache
        // whenever it has them instead of re-downloading.
        fetchArgs: { cache: "force-cache" },
        progress: function (key, current, total) {
          const k = String(key || "");
          if (k.indexOf("fetch:") === 0) {
            const asset = k.slice(6);
            const cur = Math.max(0, current || 0);
            const prev = seen[asset] || 0;
            if (cur > prev) { downloaded += cur - prev; seen[asset] = cur; }
            const frac = Math.min(1, downloaded / grandTotal);
            report(
              "Downloading AI model… " + formatMB(downloaded) + " MB of " + totalMB + " MB",
              11 + frac * 73
            );
          } else if (k.indexOf("compute:") === 0) {
            // compute steps: decode 0, inference 1, mask 2, encode 3–4 (of 4).
            const step = Math.max(0, Math.min(4, current || 0));
            report("Removing background…", 85 + (step / 4) * 12);
          } else {
            report("Removing background…", 85);
          }
        },
      });
    } catch (e) {
      throw new Error(
        "Background removal failed. " +
        (e && e.message ? e.message : "Please try a different image, or a smaller one.") +
        " Your image never left this browser."
      );
    }
    report("Finishing up…", 98);
    const cutoutImg = await loadImageFromBlob(cutoutBlob);
    const cutoutCanvas = document.createElement("canvas");
    cutoutCanvas.width = cutoutImg.naturalWidth;
    cutoutCanvas.height = cutoutImg.naturalHeight;
    // willReadFrequently: this canvas is read back for stats/corner checks.
    cutoutCanvas.getContext("2d", { willReadFrequently: true }).drawImage(cutoutImg, 0, 0);
    report("Done", 100);
    return {
      cutoutBlob: cutoutBlob,
      cutoutImg: cutoutImg,
      cutoutCanvas: cutoutCanvas,
      width: cutoutImg.naturalWidth,
      height: cutoutImg.naturalHeight,
      origImg: origImg,
      origCanvas: origCanvas,
      wasDownscaled: wasDownscaled,
    };
  } finally {
    stopClock();
  }
}

/** Percentage of fully-transparent pixels in a canvas (sampled, max ~250k px). */
export function transparentPercent(canvas) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 250000)));
  let total = 0;
  let clear = 0;
  for (let y = 0; y < h; y += step) {
    const row = ctx.getImageData(0, y, w, 1).data;
    for (let x = 0; x < w; x += step) {
      total++;
      if (row[x * 4 + 3] === 0) clear++;
    }
  }
  return total ? (clear / total) * 100 : 0;
}

/** Corner alpha values of a canvas (proves the background really went transparent). */
export function cornerAlphas(canvas) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  function at(x, y) {
    return ctx.getImageData(x, y, 1, 1).data[3];
  }
  return {
    topLeft: at(0, 0),
    topRight: at(w - 1, 0),
    bottomLeft: at(0, h - 1),
    bottomRight: at(w - 1, h - 1),
  };
}
