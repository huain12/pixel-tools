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
 * includes onnxruntime-web) only when the user clicks the process button.
 * Model weights (~42 MB, isnet_quint8) download from the IMG.LY CDN
 * (staticimgly.com) on first use and are then cached by the browser.
 * USER IMAGES NEVER LEAVE THE BROWSER: segmentation runs locally via
 * ONNX Runtime Web (WebAssembly). No upload, no backend, no API key.
 */

export const IMGLY_VERSION = "1.7.0";
export const IMGLY_ESM_URL =
  "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm";
/* Quantized ISNet model: 42.3 MB first-run download, good quality for
 * portraits and product photos. (isnet_fp16 = 84 MB, isnet = 168 MB.) */
export const MODEL = "isnet_quint8";
/* Images larger than this on their longest side are downscaled before
 * segmentation (disclosed on every tool page). */
export const MAX_SIDE = 2000;
export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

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

/**
 * Segment one image file. Returns:
 *   { cutoutBlob, cutoutImg, cutoutCanvas, width, height,
 *     origImg, origCanvas, wasDownscaled }
 * cutoutCanvas holds the RGBA cutout pixels (alpha = segmentation mask),
 * so sibling tools can composite new backgrounds without re-running the AI.
 * onProgress(label, percent) is called with human-readable progress.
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
  const report = function (label, pct) {
    if (typeof onProgress === "function") onProgress(label, pct);
  };
  report("Reading your image…", 5);
  const origImg = await loadImageFromBlob(file);
  const origCanvas = document.createElement("canvas");
  origCanvas.width = origImg.naturalWidth;
  origCanvas.height = origImg.naturalHeight;
  origCanvas.getContext("2d").drawImage(origImg, 0, 0);

  const workCanvas = downscaleImage(origImg, MAX_SIDE);
  const wasDownscaled =
    workCanvas.width !== origImg.naturalWidth || workCanvas.height !== origImg.naturalHeight;
  const workBlob = await canvasToBlob(workCanvas, "image/png");

  const removeBackground = await loadRemoveBackground();
  report("AI model ready — removing background…", 30);
  let cutoutBlob;
  try {
    cutoutBlob = await removeBackground(workBlob, {
      model: MODEL,
      device: "cpu",
      output: { format: "image/png", quality: 1 },
      progress: function (key, current, total) {
        // First run: the model + WASM files download (key names the asset).
        // Later runs: cached, so this jumps straight to inference.
        let pct = 30;
        if (total > 0) pct = 30 + Math.round((current / total) * 55);
        const shortKey = String(key).split("/").pop();
        report("Downloading AI model (" + shortKey + ")…", Math.min(85, pct));
      },
    });
  } catch (e) {
    throw new Error(
      "Background removal failed. " +
      (e && e.message ? e.message : "Please try a different image, or a smaller one.") +
      " Your image never left this browser."
    );
  }
  report("Finishing up…", 95);
  const cutoutImg = await loadImageFromBlob(cutoutBlob);
  const cutoutCanvas = document.createElement("canvas");
  cutoutCanvas.width = cutoutImg.naturalWidth;
  cutoutCanvas.height = cutoutImg.naturalHeight;
  cutoutCanvas.getContext("2d").drawImage(cutoutImg, 0, 0);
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
