# RAMZ / رمز — Passport Forensics Dashboard

A private, offline-first passport inspection app. RAMZ reads the MRZ, reads the
printed data page (VIZ), compares the two field by field, looks for visual
manipulation signals, and combines everything into one explained suspicion
score. Arabic and English with full RTL/LTR support.

Everything runs in the browser. Passport images and personal data are never
uploaded or stored.

## What it does

### MRZ / ICAO
- Reads both MRZ lines from an uploaded or camera photo, entirely locally.
- Corrects OCR-B confusions, cross-checks multiple readings and separates likely
  reading errors from tampering signals.
- Runs the original 20+ ICAO Doc 9303 checks and the 0–100 suspicion score.
- Handles read errors without turning uncertainty into a fraud verdict.

### Printed data page (VIZ)
- Extracts full name (and surname / given names separately), passport number,
  personal number, document type, issuing country, nationality, date of birth,
  sex, issue date, expiry date, place of birth, place of issue and issuing
  authority when the printed labels are readable. Labels may sit above, beside
  or inline with their values.
- Supports several label languages (English, Arabic, French, Spanish, German).
- Normalises dates (including month names), nationality names/codes, sex codes
  and spacing before comparing.
- Compares field by field with the MRZ, including OCR confusions (`O/0`, `I/1`,
  `S/5`, `B/8`, `Z/2`, `G/6`, …).
- Uses multi-pass OCR (raw, contrast-normalised, general layout, deskewed,
  local-threshold; extra passes run only while a core field is missing) and
  keeps the most complete reading when passes disagree only by truncation.
- The MRZ is decoded field by field (document type, issuing state, names,
  passport no., nationality, dates, sex, personal no.) and every field that
  exists on either side gets a row: field, source (printed + MRZ / printed only /
  MRZ only), printed value, MRZ value, OCR confidence and status.
- Confidence is the measured OCR value; if none was measured it shows "—", never
  a made-up number. Statuses:
  - **match** (green), **mismatch** (red), **manual review** (amber),
    **not available** (grey: not read, empty in the MRZ, or printed-only).
- A difference is red only when the OCR reading is reliable. Look-alike glyphs
  (0/O, 1/I, 8/B …) or a single digit/letter off at middling confidence stay
  amber; very confident readings of a different value are red. If the MRZ itself
  failed its checks, differences are amber, not red.

### Visual verification
Measured locally on the uploaded image with canvas analysis:
- Sharpness, brightness, contrast and clipped highlights.
- JPEG blockiness and ELA-style re-compression patches.
- Background-tone and sensor-noise consistency across the page.
- OCR geometry: font-size outliers, baseline shifts, irregular word spacing.
- Image-quality findings are **advice only** (blur, dark, low contrast). They do
  not add fraud points.
- Manipulation signals are **suspicious signals**, never proof, and never a
  standalone verdict.

### Combined risk score
`risk.js` combines four layers onto the unchanged MRZ engine result:
1. MRZ / ICAO checks (base score).
2. VIZ mismatches (capped).
3. Visual manipulation signals (capped).
4. OCR uncertainty (low confidence, fallback reading, unclear image).

To avoid double-counting, a VIZ mismatch on a field that the MRZ already failed
is heavily discounted. Every added point has a bilingual explanation. Score
bands: `clean < 15`, `notice 15–39`, `suspicious 40–69`, `high 70+`.

### Navigation
- Collapsible sidebar (desktop): icons-only rail with tooltips, state remembered
  in `localStorage` (`ramz-sidebar`) and restored before first paint. Phones and
  tablets get an off-canvas drawer (backdrop, Esc, focus handling). A solid
  selection pill slides between sections; reduced-motion is respected.

### Reports, history and PWA
- Forensic report with score breakdown, per-field comparison, visual signals,
  quality notes and observations.
- Download as JSON or print/PDF.
- Optional local history (max 50 report snapshots). Images are never saved.
- Installable PWA; service worker caches the app, OCR model and language packs
  for offline use after the first online load.

## Run locally

A local HTTP server is required: service workers and the OCR worker do not run
from `file://`.

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8765/>.

## Deploy

Upload the whole folder to any static host over HTTPS (GitHub Pages, Netlify,
Cloudflare Pages, an intranet server). Keep `vendor/tesseract`, `tessdata` and
`icons` next to `index.html`; `tests` is only for development and can be left
out. All paths are relative, so sub-path hosting works. Open the site once
online so the offline cache can install.

## Using the app

| View | Purpose |
| --- | --- |
| **Dashboard** | Score summary, status pills and quick actions. |
| **Scan passport** | Drag-and-drop or camera upload, preview, progress, results. |
| **Manual MRZ** | Type the two MRZ lines and run the checks without an image. |
| **Visual verification** | Image metrics, manipulation signals and detected regions. |
| **Forensic report** | Full explained report; Download JSON / Print. |
| **History** | Saved report snapshots (opt-in, local only); reopen or delete. |
| **Method & accuracy** | How the checks and score work, plus the benchmark. |
| **Settings** | Language, VIZ OCR language, motion, offline status, data reset. |

Status colours: green = match, red = mismatch, amber = manual review,
grey = not detected. A warning is always a reason to look closer, not a verdict.

## Privacy

- No network calls for scanning, reading, comparison or scoring.
- No passport image is uploaded, saved in history or sent anywhere.
- History stores only the generated report snapshot, after an explicit click,
  in `localStorage` on this device.
- The only network use is the initial download of the local OCR assets, which
  the service worker then caches.

## Accuracy and honest limits

- Line 1 of the MRZ (name/nationality) is outside the international check-digit
  calculation; a forger who recomputes every check digit cannot be caught from
  the MRZ alone.
- VIZ extraction depends on image quality, perspective and the printed label
  language. Unreadable fields are reported as **not detected**, not as fraud.
- Visual signals depend on camera, lighting and compression; they are
  statistical outliers, not confirmed edits.
- The result is a suspicion indicator for a human reviewer, not a legal verdict.

## Verification

```powershell
node tests/test-engine.cjs
node tests/test-viz.cjs
```

`test-viz.cjs` covers printed-field extraction in three layouts, MRZ decoding,
date/name/country normalisation, tampered printed fields (detected), OCR-noise
cases (not called mismatches) and the never-invent-data rules.

`test-engine.cjs` covers the official ICAO specimen, 1,000 valid synthetic passports, every tamper
class, check-digit failures, OCR read-error handling and Egypt passport-number
format rules.

Manual/browser checks cover genuine and edited printed fields (name, DOB,
passport number, expiry), blurred and dark photos, OCR confusions, missing
fields, manual MRZ entry, all navigation, report download, both languages,
mobile width and offline mode.

## Project layout

| File | Role |
| --- | --- |
| `engine.js` | MRZ / ICAO validation and base scoring engine (unchanged). |
| `ocr.js` | Local Tesseract pipeline: multi-pass MRZ reading, VIZ passes. |
| `viz.js` | Printed-field extraction, MRZ decoding, normalisation and comparison. |
| `visual.js` | Canvas image forensics and OCR layout signals. |
| `risk.js` | Combined score, caps, dedupe and explained warnings. |
| `i18n.js` | Presentation-only Arabic/English strings and report localisation. |
| `app.js` | UI flows, navigation, rendering, reports, history, downloads. |
| `style.css` | Solid-colour responsive design, RTL/LTR, print styles. |
| `pwa.js`, `sw.js`, `manifest.webmanifest` | Install and offline support. |
| `eval_results.json` | Synthetic benchmark shown on the Method view. |
| `tests/test-engine.cjs` | Engine regression checks. |
| `tests/test-viz.cjs` | Printed-field extraction and comparison checks. |
