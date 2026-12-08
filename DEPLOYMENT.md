# Deployment Guide — Pixel Tools Hub on GitHub Pages

Live URL after deployment: **https://huain12.github.io/pixel-tools/**

Repository: **huain12/pixel-tools** (NEW — does not exist yet)

## What you are deploying

A static website: plain HTML + CSS + vanilla JavaScript. No build step, no backend,
no database, no paid APIs. All 60 tools run in the visitor's browser. The only
runtime CDN use is the @imgly background-removal library + model, loaded on
demand when a visitor clicks Remove Background on one of the 4 segmentation
tool pages — no ad code is installed anywhere.

Package: `~/workspace/your_files/pixel-tools.zip` (92 files — all site files +
BUILD_REPORT.md + DEPLOYMENT.md; build/verification docs excluded).

## Step 1 — Create the repository

1. Go to https://github.com/new while signed in as **huain12**.
2. Repository name: `pixel-tools`
3. Description (optional): `Pixel Tools Hub — 60+ free image & design tools. Create. Edit. Optimize.`
4. Visibility: **Public** (GitHub Pages on the free plan needs a public repo).
5. Do NOT tick "Add a README file" — the project already has its own files.
   (If GitHub forces a README, delete it after upload or keep it; it does not affect Pages.)
6. Click **Create repository**.

## Step 2 — Upload the files

Option A — web upload (easiest):

1. On the new empty repository page, click **"uploading an existing file"**.
2. Drag ALL files and folders from inside the `pixel-tools` folder into the GitHub upload area:
   `index.html`, `about.html`, `contact.html`, `privacy-policy.html`, `disclaimer.html`,
   `terms.html`, `404.html`, `favicon.ico`, `sitemap.xml`, `robots.txt`, `css/`, `js/`,
   `categories/`, `tools/`.
   Keep the folder structure exactly as it is — `tools/`, `categories/`, `css/` and `js/`
   must stay as subfolders. (Uploading a ZIP file itself does NOT work; upload the extracted files.)
   **Do NOT upload** `TOOLS-REGISTRY.md`, `PIXEL-TEMPLATE.md`, `AI-REMOVAL-NOTES.md`,
   `VERIFICATION_REPORT.md` or `verification-results.json` (build/verification docs only).
   `BUILD_REPORT.md` and `DEPLOYMENT.md` may be uploaded or left out — they do not affect the site.
3. Scroll down, click **Commit changes**.

Option B — git (if you use a terminal):

```bash
git clone https://github.com/huain12/pixel-tools.git
cd pixel-tools
# copy all files from the pixel-tools folder into this folder (except the 5 docs listed above)
git add .
git commit -m "Pixel Tools Hub website: 60 image & design tools, SEO, legal pages"
git push origin main
```

## Step 3 — Enable GitHub Pages

1. In the repository, go to **Settings → Pages** (left sidebar).
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Branch: **main**, folder: **/(root)**. Click **Save**.
4. Wait 1–3 minutes. GitHub will show a green banner with your live URL:
   `https://huain12.github.io/pixel-tools/`

## Step 4 — Verify the live site

1. Open https://huain12.github.io/pixel-tools/ — the homepage should load with
   the tool search, 10 category cards, Popular and Latest tools.
2. Open one category, e.g. https://huain12.github.io/pixel-tools/categories/background-editing.html
   — it should list 6 tools.
3. Open the flagship tool, https://huain12.github.io/pixel-tools/tools/background-remover.html
   — upload a real photo, click Remove Background, wait for the first-run model
   download (~42 MB, up to ~1 minute), and confirm the result has a transparent
   background (checkerboard preview) and the Download button gives a transparent PNG.
4. Open one more tool, e.g. https://huain12.github.io/pixel-tools/tools/image-to-cartoon.html
   and try it — it must work in the browser.
5. Open https://huain12.github.io/pixel-tools/sitemap.xml — it should list 77 URLs.
6. Open a wrong URL, e.g. https://huain12.github.io/pixel-tools/nope.html —
   the custom 404 page should appear.
7. On a phone, check the menu button, the theme toggle (Light/Dark) and that no
   page scrolls sideways.

## If Pages shows 404

- Wait a few more minutes — the first deploy can take up to 10 minutes.
- Check **Settings → Pages**: the source must be branch **main**, folder **/(root)**.
- Check the repository actually contains `index.html` in the root (not inside a
  subfolder). If all files went into a `pixel-tools/` subfolder by mistake, move them
  to the repository root.
- Check **Actions** tab: the "pages build and deployment" run must be green.
  If it failed, open it and read the error.

## Step 5 — Monetag (do ONLY if the user approves)

**No ad code is installed, and no zone exists for this site. Do NOT do this step
unless the user explicitly approves it.**

1. In Monetag, add the site `huain12.github.io` (already a verified domain for
   the GTA6/Free Tools/All Tools sites; a new zone under it may be needed —
   Monetag registers by domain, so check what the dashboard shows).
2. Verify the site using the method Monetag gives you (meta tag in `<head>`).
   The ad-placement comments in `index.html` mark where the tag goes.
3. Only after verification, create a Multitag zone, copy the REAL script code
   Monetag gives you, and paste it into `index.html` right after the verification
   tag. Never invent a zone number or publisher ID.
4. Re-upload `index.html`, wait for Pages to redeploy, and confirm the script
   is present on the live page.

## Step 6 — Google Search Console (do AFTER the site is live)

1. Add a URL-prefix property for `https://huain12.github.io/pixel-tools/`.
2. Verify ownership with the HTML-tag method (add the tag to `index.html`,
   re-upload, then click Verify).
3. Submit the sitemap: `https://huain12.github.io/pixel-tools/sitemap.xml`.
4. Use URL Inspection on the homepage and click **Request indexing**.

## Step 7 — Optional: Google Analytics

If you want visitor stats later, create a GA4 property, take the Measurement ID
(`G-XXXXXXX`) and add the gtag snippet to every page's `<head>`. Not required
for launch.

## Files in this package

- `index.html` — homepage (search, categories, Popular/Latest/Recently Used/All Tools)
- `categories/*.html` — 10 category pages (6 tools each)
- `tools/*.html` — 60 tool pages
- `about.html`, `contact.html`, `privacy-policy.html`, `disclaimer.html`, `terms.html`
- `404.html`, `favicon.ico`, `sitemap.xml`, `robots.txt`
- `css/style.css`, `js/main.js`, `js/bg-removal.js`, `js/vendor/` (gif.js, UPNG, omggif, ImageTracer, jsQR, pako)
- `TOOLS-REGISTRY.md` — single source of truth for all 60 tools (do NOT deploy)
- `PIXEL-TEMPLATE.md` — page template (do NOT deploy)
- `AI-REMOVAL-NOTES.md` — @imgly integration record (do NOT deploy)
- `BUILD_REPORT.md` — build + verification summary
- `DEPLOYMENT.md` — this file
