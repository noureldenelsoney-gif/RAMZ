
"use strict";
/* RAMZ — visual manipulation signals.
   Measures the uploaded image locally: sharpness, exposure, compression
   blockiness, re-compression (ELA-style) patches, background and noise
   consistency, plus OCR line geometry (font size, baseline, spacing).
   Every result is a *signal for review*, never proof of forgery. */
(function (G) {
  const MAX_SIDE = 1000;
  const TILES = 6;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : a));
  const round = (v, n = 0) => {
    const k = 10 ** n;
    return Math.round((Number.isFinite(v) ? v : 0) * k) / k;
  };

  function median(values) {
    if (!values.length) return 0;
    const a = [...values].sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function mad(values, center) {
    const m = center == null ? median(values) : center;
    return median(values.map((v) => Math.abs(v - m))) || 0;
  }

  function robustZ(value, values, m, d) {
    const center = m == null ? median(values) : m;
    const spread = d == null ? mad(values, center) : d;
    const scale = spread > 0.001 ? spread * 1.4826 : Math.max(1, Math.abs(center) * 0.05);
    return (value - center) / scale;
  }

  // JPEG blocking can only be measured on native pixels: any resize smooths
  // the 8x8 grid away. Use the whole image when it is small enough, otherwise
  // a native-resolution centre crop whose origin is aligned to the 8px grid.
  function nativeGrid(img) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const cap = 1800;
    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (Math.max(iw, ih) > cap) {
      sw = Math.min(cap, iw); sh = Math.min(cap, ih);
      sx = Math.floor((iw - sw) / 2 / 8) * 8;
      sy = Math.floor((ih - sh) / 2 / 8) * 8;
    }
    const c = document.createElement("canvas");
    c.width = sw; c.height = sh;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const px = x.getImageData(0, 0, sw, sh).data;
    const g = new Float32Array(sw * sh);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) {
      g[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }
    return { g, w: sw, h: sh, native: sw === iw && sh === ih };
  }

  function prepare(img) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.min(1, MAX_SIDE / Math.max(iw, ih));
    const w = Math.max(32, Math.round(iw * scale));
    const h = Math.max(32, Math.round(ih * scale));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, iw, ih, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) {
      g[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }
    return { canvas: c, w, h, g, px, scale, iw, ih };
  }

  function exposureStats(g) {
    let sum = 0, sum2 = 0, dark = 0, bright = 0;
    for (let i = 0; i < g.length; i++) {
      const v = g[i];
      sum += v; sum2 += v * v;
      if (v < 12) dark++;
      if (v > 245) bright++;
    }
    const n = g.length;
    const mean = sum / n;
    return { mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), dark: dark / n, bright: bright / n };
  }

  function laplacian(g, w, h) {
    // Variance of the 4-neighbour Laplacian. Higher = sharper text/edges.
    let sum = 0, sum2 = 0, n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
        sum += v; sum2 += v * v; n++;
      }
    }
    const mean = n ? sum / n : 0;
    return n ? sum2 / n - mean * mean : 0;
  }

  // JPEG blocking: compare differences across 8-pixel boundaries with
  // differences inside blocks. Only meaningful at native resolution.
  function blockiness(g, w, h) {
    let edge = 0, edgeN = 0, inner = 0, innerN = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 1; x < w; x++) {
        const d = Math.abs(g[y * w + x] - g[y * w + x - 1]);
        if (x % 8 === 0) { edge += d; edgeN++; } else { inner += d; innerN++; }
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 1; y < h; y++) {
        const d = Math.abs(g[y * w + x] - g[(y - 1) * w + x]);
        if (y % 8 === 0) { edge += d; edgeN++; } else { inner += d; innerN++; }
      }
    }
    if (!edgeN || !innerN) return 1;
    return (edge / edgeN) / Math.max(0.01, inner / innerN);
  }

  function tileGrid(values, w, h, cols, rows, pick) {
    const out = [];
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const x0 = Math.floor(tx * w / cols), x1 = Math.floor((tx + 1) * w / cols);
        const y0 = Math.floor(ty * h / rows), y1 = Math.floor((ty + 1) * h / rows);
        out.push({ tx, ty, x0, y0, x1, y1, value: pick(x0, y0, x1, y1) });
      }
    }
    return out;
  }

  function backgroundTiles(g, w, h) {
    return tileGrid(null, w, h, TILES, TILES, (x0, y0, x1, y1) => {
      let s = 0, s2 = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const v = g[y * w + x]; s += v; s2 += v * v; n++;
      }
      const mean = n ? s / n : 0;
      return { mean, std: Math.sqrt(Math.max(0, (n ? s2 / n : 0) - mean * mean)), n };
    });
  }

  function noiseTiles(g, w, h) {
    return tileGrid(null, w, h, TILES, TILES, (x0, y0, x1, y1) => {
      let s = 0, n = 0;
      for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) {
        for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
          const i = y * w + x;
          const v = Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]);
          s += v; n++;
        }
      }
      return n ? s / n : 0;
    });
  }

  async function elaCanvas(canvas) {
    const url = canvas.toDataURL("image/jpeg", 0.92);
    const img = await new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i); i.onerror = no; i.src = url;
    });
    const c = document.createElement("canvas");
    c.width = canvas.width; c.height = canvas.height;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    return c;
  }

  function elaTiles(base, again, w, h) {
    const a = base.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const b = again.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    return tileGrid(null, w, h, TILES, TILES, (x0, y0, x1, y1) => {
      let s = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        n++;
      }
      return n ? s / (n * 3) : 0;
    });
  }

  function ocrLines(layout) {
    const out = [];
    for (const block of layout?.blocks || []) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          const text = String(line.text || "").trim();
          if (!text || !line.bbox) continue;
          const b = line.bbox;
          const h = b.y1 - b.y0;
          if (h < 6 || text.length < 2) continue;
          out.push({ text, bbox: b, conf: Number(line.confidence) || 0, words: line.words || [], h });
        }
      }
    }
    return out;
  }

  function groupRows(lines) {
    const rows = [];
    const sorted = [...lines].sort((p, q) => (p.bbox.y0 + p.bbox.y1) / 2 - (q.bbox.y0 + q.bbox.y1) / 2);
    for (const line of sorted) {
      const cy = (line.bbox.y0 + line.bbox.y1) / 2;
      const row = rows.find((r) => Math.abs(r.cy - cy) <= Math.max(6, Math.min(r.h, line.h) * 0.55));
      if (row) {
        row.lines.push(line);
        row.h = median(row.lines.map((l) => l.h));
        row.cy = (row.cy * (row.lines.length - 1) + cy) / row.lines.length;
      } else {
        rows.push({ cy, h: line.h, lines: [line] });
      }
    }
    return rows;
  }

  function layoutSignals(layout, metrics) {
    const signals = [];
    const lines = ocrLines(layout).filter((l) => l.conf >= 45);
    if (lines.length < 4) return signals;

    const rows = groupRows(lines).filter((r) => r.lines.length >= 2);
    let heightOutliers = 0, baselineOutliers = 0, worstHeight = 0, worstBaseline = 0;

    for (const row of rows) {
      const heights = row.lines.map((l) => l.h);
      const mh = median(heights);
      if (mh < 10) continue;
      for (const line of row.lines) {
        const dh = Math.abs(line.h - mh) / mh;
        if (dh > 0.42) { heightOutliers++; worstHeight = Math.max(worstHeight, dh); }
      }
      const bottoms = row.lines.map((l) => l.bbox.y1);
      const mb = median(bottoms);
      for (const line of row.lines) {
        const db = Math.abs(line.bbox.y1 - mb) / mh;
        if (db > 0.32) { baselineOutliers++; worstBaseline = Math.max(worstBaseline, db); }
      }
    }

    let spacingOutliers = 0, spacingRows = 0, worstSpacing = 0;
    for (const line of lines) {
      const words = (line.words || []).filter((w) => w.bbox && String(w.text || "").trim());
      if (words.length < 3) continue;
      spacingRows++;
      const sorted = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0);
      const gaps = [];
      for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i].bbox.x0 - sorted[i - 1].bbox.x1;
        if (gap >= 0) gaps.push(gap);
      }
      if (gaps.length < 2) continue;
      const meanW = sorted.reduce((s, w) => s + (w.bbox.x1 - w.bbox.x0), 0) / sorted.length;
      const mg = median(gaps);
      if (mg <= 0) continue;
      const dev = gaps.map((g) => Math.abs(g - mg) / Math.max(2, meanW));
      const bad = dev.filter((d) => d > 0.55).length;
      if (bad) { spacingOutliers += bad; worstSpacing = Math.max(worstSpacing, ...dev); }
    }

    metrics.fontHeightVariation = round(rows.length ? heightOutliers / Math.max(1, rows.reduce((s, r) => s + r.lines.length, 0)) * 100 : 0, 1);
    metrics.baselineShift = round(baselineOutliers, 0);
    metrics.spacingVariation = round(spacingRows ? spacingOutliers / Math.max(1, spacingRows) : 0, 2);

    // Increased weight for inconsistent font height.
    // This is a strong manipulation indicator, but not standalone proof.
    if (heightOutliers >= 2 && worstHeight > 0.5) {
      signals.push({
        id: "fontInconsistent",
        type: "manipulation",
        severity: "high",
        points: 20,
        view: "visual",
        metrics: { ratio: round(worstHeight * 100, 1), count: heightOutliers }
      });
    }

    if (baselineOutliers >= 3 && worstBaseline > 0.5) {
      signals.push({
        id: "baselineShift", type: "manipulation", severity: "low", points: 3,
        view: "visual", metrics: { count: baselineOutliers, ratio: round(worstBaseline * 100, 1) }
      });
    }

    if (spacingOutliers >= 3 && worstSpacing > 0.9) {
      signals.push({
        id: "spacingIrregular", type: "manipulation", severity: "low", points: 3,
        view: "visual", metrics: { count: spacingOutliers, ratio: round(worstSpacing, 1) }
      });
    }
    return signals;
  }

  function addRegion(regions, tile, w, h, iw, ih, type) {
    regions.push({
      type,
      x: tile.x0 / w,
      y: tile.y0 / h,
      w: (tile.x1 - tile.x0) / w,
      h: (tile.y1 - tile.y0) / h
    });
    return regions;
  }

  function build(metrics, signals, regions) {
    const manipulation = signals.filter((s) => s.type === "manipulation");
    const score = clamp(Math.round(manipulation.reduce((s, x) => s + (Number(x.points) || 0), 0)), 0, 100);
    return { analyzed: true, score, signals, metrics, regions };
  }

  async function analyze(img, band, layout) {
    const p = prepare(img);
    const { w, h, g, canvas } = p;
    const exp = exposureStats(g);
    const sharp = laplacian(g, w, h);
    const signals = [];
    const regions = [];
    const metrics = {
      width: p.iw, height: p.ih,
      sharpness: round(sharp, 1),
      brightness: round(exp.mean, 1),
      contrast: round(exp.std, 1),
      darkShare: round(exp.dark * 100, 1),
      brightShare: round(exp.bright * 100, 1),
      compression: null,
      elaPeak: null,
      background: null,
      noiseSpread: null
    };

    // ---- image quality (advice, never fraud) ----
    // Cream/white document paper normally sits around 220–240 mean; only call
    // it overexposed when it is near clipping or a large share is pure white.
    if (exp.mean < 90 || (exp.mean < 125 && exp.std < 30)) signals.push({ id: "dark", type: "quality", severity: "low", points: 0, view: "image", metrics: { value: metrics.brightness } });
    if (exp.mean > 242 || exp.bright > 0.2) signals.push({ id: "overexposed", type: "quality", severity: "low", points: 0, view: "image", metrics: { value: metrics.brightness, share: metrics.brightShare } });
    if (sharp < 38) signals.push({ id: "blur", type: "quality", severity: "low", points: 0, view: "image", metrics: { value: metrics.sharpness } });
    if (exp.std < 24) signals.push({ id: "lowContrast", type: "quality", severity: "low", points: 0, view: "image", metrics: { value: metrics.contrast } });

    // ---- compression grid (native pixels) ----
    try {
      const native = nativeGrid(img);
      const block = blockiness(native.g, native.w, native.h);
      metrics.compression = round(block, 2);
      if (block > 1.55) signals.push({ id: "compression", type: "manipulation", severity: "low", points: 3, view: "image", metrics: { value: metrics.compression } });
    } catch (_) { /* native read unavailable: skip */ }

    // ---- recompression patches ----
    try {
      const again = await elaCanvas(canvas);
      const tiles = elaTiles(canvas, again, w, h).sort((a, b) => b.value - a.value);
      const values = tiles.map((t) => t.value);
      const med = median(values);
      const peak = tiles[0]?.value || 0;
      metrics.elaPeak = round(peak, 2);
      const ratio = peak / Math.max(0.35, med);
      if (ratio > 2.6 && peak > 5.5) {
        signals.push({ id: "elaPatch", type: "manipulation", severity: "medium", points: 7, view: "image", metrics: { ratio: round(ratio, 2), peak: metrics.elaPeak } });
        for (const t of tiles.slice(0, 2)) if (t.value > Math.max(peak * 0.6, med * 1.8)) addRegion(regions, t, w, h, p.iw, p.ih, "ela");
      }
    } catch (_) { /* canvas re-encode unavailable: skip */ }

    // ---- background consistency ----
    // A pasted photo/paper patch usually shifts a tile's mean tone well away
    // from the page. Compare each tile both robustly (median/MAD) and by raw
    // tone difference, because a strongly textured page inflates the MAD and
    // can hide a clear tone jump. "Background spread" combines both scales.
    const bg = backgroundTiles(g, w, h);
    const means = bg.map((t) => t.value.mean);
    const bm = median(means), bd = mad(means, bm);
    // z > 3.5 is calibrated so a genuine skewed/lighting-graded scan (measured
    // up to ~2.6) stays below the line while a pasted photo patch (>= 3.8)
    // triggers. Both the robust score and the raw tone step must agree, which
    // rejects slow gradients and ordinary printed text areas.
    let bgBad = 0, bgZ = 0, bgDiff = 0;
    for (const t of bg) {
      const z = Math.abs(robustZ(t.value.mean, means, bm, bd));
      const diff = Math.abs(t.value.mean - bm);
      bgZ = Math.max(bgZ, z);
      bgDiff = Math.max(bgDiff, diff);
      if (z > 3.5 && diff > 50) bgBad++;
    }
    metrics.background = round(bgZ, 1);
    if (bgBad >= 1) {
      signals.push({ id: "backgroundPatch", type: "manipulation", severity: "medium", points: 6, view: "image", metrics: { tiles: bgBad, z: round(bgZ, 1), diff: round(bgDiff, 0) } });
      const worst = bg
        .map((t) => {
          const z = Math.abs(robustZ(t.value.mean, means, bm, bd));
          const diff = Math.abs(t.value.mean - bm);
          return { t, rank: Math.max(z, diff / 10) };
        })
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 2);
      for (const x of worst) addRegion(regions, x.t, w, h, p.iw, p.ih, "background");
    }

    // ---- noise consistency ----
    const ns = noiseTiles(g, w, h);
    const vals = ns.map((t) => t.value);
    const nm = median(vals), nd = mad(vals, nm);
    let noiseBad = 0, noiseWorst = 0;
    for (const t of ns) {
      const z = robustZ(t.value, vals, nm, nd);
      const ratio = t.value / Math.max(0.5, nm);
      if (Math.abs(z) > 4.2 && ratio > 2.1) { noiseBad++; noiseWorst = Math.max(noiseWorst, ratio); }
    }
    metrics.noiseSpread = round(noiseWorst, 2);
    if (noiseBad >= 1 && noiseWorst > 2.4) {
      signals.push({ id: "noisePatch", type: "manipulation", severity: "low", points: 4, view: "image", metrics: { tiles: noiseBad, ratio: metrics.noiseSpread } });
      const worst = ns.filter((t) => t.value / Math.max(0.5, nm) > 2).sort((a, b) => b.value - a.value).slice(0, 1);
      for (const t of worst) addRegion(regions, t, w, h, p.iw, p.ih, "noise");
    }

    // ---- OCR geometry ----
    signals.push(...layoutSignals(layout, metrics));

    // Regions can overlap on busy photos; keep the strongest few and cap size.
    const seen = new Set();
    const cleanRegions = [];
    for (const r of regions) {
      const key = `${Math.round(r.x * 12)}:${Math.round(r.y * 12)}:${r.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleanRegions.push({
        type: r.type,
        x: clamp(r.x, 0, 1), y: clamp(r.y, 0, 1),
        w: clamp(r.w, 0.03, 0.5), h: clamp(r.h, 0.03, 0.5)
      });
      if (cleanRegions.length >= 5) break;
    }

    return build(metrics, signals, cleanRegions);
  }

  G.KashefVisual = { analyze, _internal: { median, mad, blockiness, laplacian, prepare, backgroundTiles, noiseTiles, elaTiles, elaCanvas, nativeGrid } };
})(typeof globalThis === "object" ? globalThis : window);
