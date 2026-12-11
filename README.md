# RAMZ/رمز — Passport MRZ Check

A private, offline-first passport MRZ reader with ICAO Doc 9303 checks, fraud
signals and printed-data (VIZ) comparison. Bilingual Arabic/English with full
RTL/LTR support.

## What it does

- Reads the two MRZ lines from an uploaded or camera photo, entirely in the browser.
- Corrects OCR-B confusions, cross-checks multiple readings and separates likely
  reading errors from tampering signals.
- Runs the original 20+ ICAO checks and the 0–100 suspicion score.
- Compares printed passport fields (several languages) with the MRZ, when readable.
- Works offline after the first online load; the OCR model and language packs are
  cached by a service worker.
- Never uploads or stores passport images. Reports are generated only on request.

## Run locally

A local HTTP server is required: service workers and the OCR worker do not run
from `file://`.

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8765/>.

## Deploy

Upload the whole folder to any static host over HTTPS (GitHub Pages, Netlify,
Cloudflare Pages, an intranet server). Keep the `vendor/tesseract`, `tessdata`
and `icons` folders next to `index.html`. Relative paths make sub-path hosting
work. Open the site once online so the offline cache can install.

## Project layout

| File | Role |
| --- | --- |
| `engine.js` | Original detection / ICAO validation / scoring engine (unchanged). |
| `ocr.js` | Local Tesseract pipeline, multi-pass MRZ reading, VIZ band detection. |
| `viz.js` | Printed-field extraction and MRZ comparison. |
| `i18n.js` | Presentation-only Arabic/English strings and report localization. |
| `app.js` | UI flows, image job guard, reports, JSON export. |
| `pwa.js`, `sw.js`, `manifest.webmanifest` | Install + offline support. |
| `style.css` | Cream/pastel responsive design, RTL/LTR and print styles. |
| `eval_results.json` | Synthetic benchmark shown on the accuracy page. |
| `tests/test-engine.cjs` | Engine regression checks (`node tests/test-engine.cjs`). |

## Verification

```powershell
node tests/test-engine.cjs
```

Covers the official ICAO specimen, 1,000 valid synthetic passports, every tamper
class, check-digit failures, OCR read-error handling and Egypt passport-number
format rules.

## Honest limits

Line 1 (name/nationality) is outside the international check-digit calculation,
and a forger who recomputes every check digit cannot be caught from the MRZ alone.
The result is a suspicion indicator, not a legal verdict.
