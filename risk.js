"use strict";
/* RAMZ — combined risk score.
   Layers: MRZ/ICAO (engine.js, unchanged) + printed data (VIZ) + OCR
   uncertainty + visual manipulation signals. Layers are capped and VIZ
   mismatches are discounted when the MRZ already failed on the same field,
   so one problem is not counted twice. */
(function (G) {
  const LEVELS = [[15, "clean"], [40, "notice"], [70, "suspicious"], [101, "high"]];

  function levelOf(score) {
    const s = Math.max(0, Math.min(100, Number(score) || 0));
    for (const [limit, name] of LEVELS) if (s < limit) return name;
    return "high";
  }

  const RELATED = {
    passport_no: ["CD_PASSPORT", "CT_PASSPORT_FMT"],
    dob: ["CD_DOB", "LG_DOB_VALID", "LG_DOB_FUTURE", "LG_AGE"],
    expiry: ["CD_EXPIRY", "LG_EXP_VALID", "LG_EXPIRED", "LG_EXP_TOO_FAR"],
    full_name: ["LG_NAME"],
    surname: ["LG_NAME"],
    given_names: ["LG_NAME"],
    nationality: ["LG_NATIONALITY", "LG_ISSUER_NAT"],
    sex: ["LG_SEX"],
    personal_no: ["CD_PERSONAL"],
    issuer: ["LG_ISSUER", "LG_ISSUER_NAT"],
    doc_type: ["FMT_DOCTYPE"]
  };

  const VIZ_BASE = { high: 14, medium: 9, low: 5 };
  const VIZ_REVIEW = { high: 2, medium: 2, low: 1 };

  function failedIds(report) {
    return new Set(
      (report?.checks || [])
        .filter((c) => c.status === "fail")
        .map((c) => c.id)
    );
  }

  function combine(report, vizRows, visual, context) {
    const ctx = context || {};
    const base = Math.max(0, Math.min(100, Number(report?.risk_score) || 0));
    const failed = failedIds(report);
    const warnings = [];
    let vizPoints = 0;
    let deduped = 0;

    for (const row of vizRows || []) {
      if (!row || row.status === "match" || row.status === "unread" || row.status === "info") continue;
      if (row.detail) continue;
      const related = RELATED[row.key] || [];
      const overlaps = related.some((id) => failed.has(id));
      let points = 0;
      let code = "";

      if (row.status === "mismatch") {
        points = VIZ_BASE[row.severity] ?? 6;
        code = "mismatch";
      } else if (row.status === "review") {
        const uncertain = ["low", "ocr", "near", "script", "mrzUncertain"].includes(row.reason);
        if (uncertain) continue;
        points = VIZ_REVIEW[row.severity] ?? 2;
        code = "review";
      } else {
        continue;
      }

      if (overlaps) {
        points = Math.round(points * 0.4 * 10) / 10;
        deduped++;
      }
      if (row.conflict) points += 1.5;
      vizPoints += points;
      warnings.push({
        layer: "viz",
        code: code + "." + row.key,
        field: row.key,
        severity: row.severity,
        points,
        deduped: overlaps,
        params: {
          field: row.key,
          printed: row.viz,
          mrz: row.mrz,
          confidence: row.confidence == null ? "—" : row.confidence
        }
      });
    }
    vizPoints = Math.min(28, Math.round(vizPoints * 10) / 10);

    let visualPoints = 0;
    for (const sig of visual?.signals || []) {
      if (sig.type !== "manipulation") continue;
      visualPoints += Number(sig.points) || 0;
      warnings.push({
        layer: "visual",
        code: sig.id,
        severity: sig.severity,
        points: Number(sig.points) || 0,
        metrics: sig.metrics || {}
      });
    }
    visualPoints = Math.min(20, Math.round(visualPoints * 10) / 10);

    let ocrPoints = 0;
    const lowConf = Array.isArray(ctx.lowConf) ? ctx.lowConf.length : 0;
    const lowViz = (vizRows || []).filter((r) => !r.detail && r.detected && r.confidence != null && r.confidence < 50).length;
    if (ctx.source === "image") {
      if (ctx.unclear) {
        ocrPoints += 4;
        warnings.push({ layer: "ocr", code: "unclear", severity: "medium", points: 4 });
      } else if (ctx.fallback) {
        ocrPoints += 3;
        warnings.push({ layer: "ocr", code: "fallback", severity: "low", points: 3 });
      }
      if (lowConf) {
        const p = Math.min(4, 1 + Math.floor(lowConf / 4));
        ocrPoints += p;
        warnings.push({ layer: "ocr", code: "lowConf", severity: "low", points: p, params: { n: lowConf } });
      }
      if (lowViz) {
        const p = Math.min(3, lowViz);
        ocrPoints += p;
        warnings.push({ layer: "ocr", code: "lowViz", severity: "low", points: p, params: { n: lowViz } });
      }
    }
    ocrPoints = Math.min(8, ocrPoints);

    let score = Math.max(0, Math.min(100, Math.round(base + vizPoints + visualPoints + ocrPoints)));

    // A reliable VIZ-vs-MRZ mismatch or a detected visual-manipulation
    // signal must always produce at least a suspicious verdict, even when
    // the MRZ itself is valid. OCR-only review warnings do not trigger this.
    const hasVizMismatch = warnings.some(
      (w) => w.layer === "viz" && w.code.startsWith("mismatch.")
    );
    const hasVisualManipulation = warnings.some((w) => w.layer === "visual");
    if (hasVizMismatch || hasVisualManipulation) {
      score = Math.max(score, 70);
    }

    const mrzFails = (report?.checks || []).filter((c) => c.status === "fail").length;
    const mrzReads = (report?.checks || []).filter((c) => c.status === "read_error").length;

    const layers = {
      mrz: { points: base, fails: mrzFails, reads: mrzReads },
      viz: { points: vizPoints, mismatches: (vizRows || []).filter((r) => !r.detail && r.status === "mismatch").length, deduped },
      visual: { points: visualPoints, signals: (visual?.signals || []).filter((s) => s.type === "manipulation").length },
      ocr: { points: ocrPoints, low: lowConf, lowViz }
    };

    return {
      score,
      level: levelOf(score),
      base,
      layers,
      warnings,
      thresholds: { clean: 15, notice: 40, suspicious: 70 }
    };
  }

  G.KashefRisk = { combine, levelOf, LEVELS, RELATED };
})(typeof globalThis === "object" ? globalThis : window);
