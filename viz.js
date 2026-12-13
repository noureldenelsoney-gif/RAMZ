"use strict";
/* RAMZ — printed data (VIZ) extraction and MRZ cross-validation.
   Runs entirely on OCR output produced locally by ocr.js. No network calls.
   Detection logic never depends on the selected UI language. */
(function (G) {
  const SPEC = [
    ["passport_no", "رقم الجواز", /(?:passport|document)\s*(?:no\.?|number|n[°º])|رقم\s*(?:جواز\s*السفر|الجواز)|(?:n[°ºo]|num[eé]ro)\s*(?:du|de)?\s*passeport|passeport\s*(?:n[°ºo]|num[eé]ro)|n(?:[úu]mero|[°ºo])\s*(?:de\s*)?pasaporte|passnummer|reisepassnummer/iu, "number"],
    ["surname", "اسم العائلة", /\b(?:surname|family\s*name|last\s*name|apellidos?|(?:familien|nach)name|nom\s*de\s*famille|nom)\b|(?:اسم\s*العائلة|اللقب)/iu, "name"],
    ["given_names", "الأسماء الأولى", /\b(?:given\s*names?|first\s*names?|forenames?|pr[eé]noms?|nombres?|vornamen?)\b|(?:الأسماء\s*الأولى|الاسم\s*الأول)/iu, "name"],
    ["full_name", "الاسم الكامل", /\b(?:full\s*(?:name|nes)|nom\s*complet|nombre\s*completo)\b|الاسم\s*الكامل/iu, "name"],
    ["dob", "تاريخ الميلاد", /\b(?:date\s*of\s*birth|birth\s*date|date\s*de\s*naissance|fecha\s*de\s*nacimiento|geburtsdatum)\b|تاريخ\s*(?:الميلاد|الولادة)/iu, "date"],
    ["sex", "النوع", /\b(?:sex|sexe|sexo|geschlecht)\b|النوع|الجنس(?!ية)/iu, "sex"],
    ["nationality", "الجنسية", /\b(?:nationality|nationalit[eé]|nacionalidad|staatsangeh[oö]rigkeit)\b|الجنسية/iu, "nationality"],
    ["issue_date", "تاريخ الإصدار", /\b(?:date\s*of\s*issue|issue\s*date|date\s*de\s*d[eé]livrance|fecha\s*de\s*expedici[oó]n|ausstellungsdatum)\b|تاريخ\s*(?:الإصدار|الاصدار)/iu, "date"],
    ["expiry", "تاريخ الانتهاء", /\b(?:date\s*of\s*expir[yea](?:tion)?|expir(?:y|ation)\s*date|valid\s*until|date\s*d['’ ]\s*expiration|fecha\s*de\s*(?:caducidad|vencimiento)|g[üu]ltig\s*bis|ablaufdatum)\b|تاريخ\s*(?:الا?نتهاء|انتهاء\s*الصلاحية)/iu, "date"],
    ["place_of_birth", "مكان الميلاد", /\b(?:place\s*of\s*birth|birth\s*place|birthplace|lieu\s*de\s*naissance|lugar\s*de\s*nacimiento|geburtsort)\b|(?:مكان|محل)\s*الميلاد/iu, "text"],
    ["personal_no", "الرقم الشخصي", /\b(?:personal\s*(?:no\b\.?|number|id\b)|national\s*(?:id\b|no\b\.?|number)|id\s*(?:no\b\.?|number)|n[°º]\s*personnel|num[eé]ro\s*personnel|pers[oö]nliche\s*nummer)|(?:الرقم\s*(?:القومي|القومى|الشخصي)|رقم\s*(?:الهوية|الهويه|قومي))/iu, "id"],
    ["doc_type", "نوع الوثيقة", /\b(?:passport\s*type|document\s*type|type\s*of\s*(?:document|passport)|type\s*de\s*document|tipo\s*de\s*documento|dokumentart|type|tipo)\b|نوع\s*(?:الوثيقة|الجواز)/iu, "doctype"],
    ["issuer", "الدولة المُصدِرة", /\b(?:country\s*code|code\s*of\s*(?:the\s*)?(?:issuing\s*)?(?:state|country)|issuing\s*(?:state|country)|code\s*du\s*pays|c[oó]digo\s*(?:del\s*)?pa[ií]s|l[aä]ndercode|ausstellender?\s*staat)\b|(?:رمز\s*الدولة|كود\s*الدولة|الدولة\s*المصدرة)/iu, "nationality"],
    ["place_of_issue", "مكان الإصدار", /\b(?:place\s*of\s*issue|issued\s*(?:at|in)|lieu\s*de\s*d[eé]livrance|lugar\s*de\s*expedici[oó]n|ausstellungsort)\b|(?:مكان|محل|جهة)\s*(?:الإصدار|الاصدار)/iu, "text"],
    ["authority", "جهة الإصدار", /\b(?:issuing\s*authority|authority|autorit[eé]|autoridad|beh[oö]rde)\b|(?:جهة\s*الإصدار|جهة\s*الاصدار|السلطة\s*المصدرة)/iu, "text"]
  ];

  const ROW_DEFS = [
    { key: "full_name", core: true },
    { key: "surname", detail: true },
    { key: "given_names", detail: true },
    { key: "passport_no", core: true },
    { key: "personal_no" },
    { key: "doc_type" },
    { key: "issuer" },
    { key: "nationality", core: true },
    { key: "dob", core: true },
    { key: "sex", core: true },
    { key: "issue_date", core: true },
    { key: "expiry", core: true },
    { key: "place_of_birth", core: true },
    { key: "place_of_issue" },
    { key: "authority" }
  ];

  const COMPARE_ORDER = ROW_DEFS.map((r) => r.key);
  const VIZ_ONLY = new Set(["issue_date", "place_of_birth", "place_of_issue", "authority"]);
  const STRICT = { confusion: 90, edit: 80, date: 85, number: 85 };

  const MONTHS = {
    JAN: 1, JANUARY: 1, JANVIER: 1, ENERO: 1, JANUAR: 1,
    FEB: 2, FEBRUARY: 2, FEVRIER: 2, FEBRERO: 2, FEBRUAR: 2,
    MAR: 3, MARCH: 3, MARS: 3, MARZO: 3, MARZ: 3, MAERZ: 3,
    APR: 4, APRIL: 4, AVRIL: 4, ABRIL: 4,
    MAY: 5, MAI: 5, MAYO: 5,
    JUN: 6, JUNE: 6, JUIN: 6, JUNIO: 6, JUNI: 6,
    JUL: 7, JULY: 7, JUILLET: 7, JULIO: 7, JULI: 7,
    AUG: 8, AUGUST: 8, AOUT: 8, AGOSTO: 8,
    SEP: 9, SEPT: 9, SEPTEMBER: 9, SEPTEMBRE: 9, SEPTIEMBRE: 9,
    OCT: 10, OCTOBER: 10, OCTOBRE: 10, OCTUBRE: 10, OKTOBER: 10,
    NOV: 11, NOVEMBER: 11, NOVEMBRE: 11, NOVIEMBRE: 11,
    DEC: 12, DECEMBER: 12, DECEMBRE: 12, DICIEMBRE: 12, DEZEMBER: 12, DEZ: 12
  };

  const CONFUSION_GROUPS = ["O0QD", "I1L", "S5", "B8", "Z2", "G6C", "A4", "T7", "UV", "MNR"];
  const ARABIC = /[\u0600-\u06FF]/;
  const LATIN = /[A-Z]/;

  function latinDigits(value) {
    return String(value == null ? "" : value)
      .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
      .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x6F0));
  }

  function stripDiacritics(value) {
    return latinDigits(value).normalize("NFD")
      .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");
  }

  function compact(value) {
    return stripDiacritics(value).toUpperCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
  }

  function iso(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 1800 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
  }

  function fullYear(y) {
    y = Number(y);
    if (y >= 100) return y;
    return y < 50 ? 2000 + y : 1900 + y;
  }

  function monthNumber(word) {
    const w = stripDiacritics(word).toUpperCase().replace(/[^A-Z]/g, "");
    if (MONTHS[w]) return MONTHS[w];
    const first = w.slice(0, 3);
    return MONTHS[first] || 0;
  }

  const DIGIT_LOOKALIKE = { O: "0", Q: "0", D: "0", I: "1", L: "1", "|": "1", Z: "2", S: "5", B: "8", G: "6" };

  function repairDigits(text) {
    return String(text).split(" ").map((tok) => {
      if (!/^[0-9OQDIL|ZSBG]{1,4}$/.test(tok) || !/[0-9]/.test(tok)) return tok;
      return tok.replace(/[OQDIL|ZSBG]/g, (c) => DIGIT_LOOKALIKE[c]);
    }).join(" ");
  }

  function dateCandidatesFrom(s) {
    const out = [];
    const push = (y, m, d) => { const v = iso(y, m, d); if (v && !out.includes(v)) out.push(v); };
    const pushYear = (yy, m, d) => {
      if (String(yy).length >= 3) { push(yy, m, d); return; }
      push(2000 + Number(yy), m, d);
      push(1900 + Number(yy), m, d);
    };

    let m;
    const isoRe = /(?:^|\D)(\d{4})[\s/.-]+(\d{1,2})[\s/.-]+(\d{1,2})(?!\d)/g;
    while ((m = isoRe.exec(s))) push(m[1], m[2], m[3]);
    if (out.length) return out;

    const bilingualRe = /(?:^|\D)(\d{1,2})\s*([A-Z]{3,12})\s*[\/\\-]\s*([A-Z]{3,12})\s*(\d{2,4})(?!\d)/g;
    while ((m = bilingualRe.exec(s))) {
      const mo = monthNumber(m[2]) || monthNumber(m[3]);
      if (mo) pushYear(m[4], mo, m[1]);
    }
    if (out.length) return out;

    const wordRe = /(?:^|\D)(\d{1,2})\s*([A-Z]{3,12})\s*(\d{2,4})(?!\d)/g;
    while ((m = wordRe.exec(s))) {
      const mo = monthNumber(m[2]);
      if (mo) pushYear(m[3], mo, m[1]);
    }
    if (out.length) return out;

    const monthFirstRe = /(?:^|\D)([A-Z]{3,12})\s*(\d{1,2})\s*,?\s*(\d{4})(?!\d)/g;
    while ((m = monthFirstRe.exec(s))) {
      const mo = monthNumber(m[1]);
      if (mo) push(m[3], mo, m[2]);
    }
    if (out.length) return out;

    const numericRe = /(?:^|\D)(\d{1,2})[\s/.-]+(\d{1,2})[\s/.-]+(\d{2,4})(?!\d)/g;
    while ((m = numericRe.exec(s))) {
      pushYear(m[3], m[2], m[1]);
      pushYear(m[3], m[1], m[2]);
    }
    return out;
  }

  function dateCandidates(value) {
    const s = compact(value).replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
    const repaired = repairDigits(s);
    const out = dateCandidatesFrom(s);
    if (repaired === s) return out;
    const fixed = dateCandidatesFrom(repaired);
    return [...fixed, ...out.filter((c) => !fixed.includes(c))];
  }

  function norm(value, type) {
    const s = String(value == null ? "" : value).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).trim();

    if (type === "number") {
      const n = stripDiacritics(s).toUpperCase().replace(/[\s.\-]/g, "");
      return /^(?=.*[A-Z0-9])[A-Z0-9]{5,12}$/.test(n) ? n : null;
    }

    if (type === "id") {
      const n = stripDiacritics(s).toUpperCase().replace(/[\s.\-/]/g, "");
      return /^[A-Z0-9]{5,16}$/.test(n) && (n.match(/\d/g) || []).length >= 4 ? n : null;
    }

    if (type === "doctype") return docTypeCode(s) ? compact(s).replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim() : null;
    if (type === "date") {
      const c = dateCandidates(s);
      return c[0] || null;
    }
    if (type === "sex") return sexCode(s);
    if (type === "nationality") {
      const n = compact(s).replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
      return n || null;
    }
    if (type === "text") {
      const n = compact(s).replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
      return n || null;
    }

    const n = stripDiacritics(s).toUpperCase().replace(/['’`´]/g, "").replace(/[.<>\-–]/g, " ").replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
    if (!n) return null;
    if (ARABIC.test(n)) return n;
    return /^[A-Z][A-Z ]*[A-Z]$/.test(n) || /^[A-Z]$/.test(n) ? n : null;
  }

  function nameTokens(value) {
    const n = norm(value, "name");
    return n ? n.split(" ").filter(Boolean) : [];
  }

  function scriptOf(value) {
    const s = String(value || "");
    if (ARABIC.test(s) && !LATIN.test(stripDiacritics(s).replace(/[\u0600-\u06FF]/g, ""))) return "ar";
    if (LATIN.test(stripDiacritics(s))) return "latin";
    return "other";
  }

  function confusable(a, b) {
    if (a === b) return true;
    return CONFUSION_GROUPS.some((g) => g.includes(a) && g.includes(b));
  }

  function confusionOnly(a, b) {
    if (a.length !== b.length) return false;
    let diff = false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      diff = true;
      if (!confusable(a[i], b[i])) return false;
    }
    return diff;
  }

  function editDistance(a, b) {
    if (a === b) return 0;
    const x = [...a], y = [...b];
    if (!x.length) return y.length;
    if (!y.length) return x.length;
    let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
    for (let i = 1; i <= x.length; i++) {
      const cur = [i];
      for (let j = 1; j <= y.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[y.length];
  }

  function tokenDistance(a, b) {
    const x = nameTokens(a), y = nameTokens(b);
    if (x.length === y.length) {
      const sx = [...x].sort().join(" "), sy = [...y].sort().join(" ");
      return editDistance(sx, sy);
    }
    return editDistance([...x].sort().join(" "), [...y].sort().join(" "));
  }

  function tokensEqual(a, b) {
    return nameForms(a).some((x) => nameForms(b).some((y) =>
      x.length > 0 && x.length === y.length && [...x].sort().join(" ") === [...y].sort().join(" ")));
}
   
    const selected = sorted.slice(start);
    const picked = [];
    let lastRight = anchorX;
    for (const w of selected) {
      const x0 = w.bbox.x0;
      const x1 = w.bbox.x1;
      if (x0 - anchorX > height * maxRightFactor) break;
      if (rightLimit != null && x0 > rightLimit) break;
      if (picked.length && x0 - lastRight > height * 2.8) break;
      picked.push(w);
      lastRight = x1;
    }
    if (!picked.length) return null;
    const raw = picked.map((w) => w.text).join(" ").trim();
    const confidence = picked.reduce((sum, w) => sum + realConfidence(w.confidence), 0) / picked.length;
    return {
      raw,
      confidence,
      x: picked[0].bbox.x0,
      y: Math.min(...picked.map((w) => w.bbox.y0)),
      y1: Math.max(...picked.map((w) => w.bbox.y1))
    };
  }

  function realConfidence(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return n <= 1 ? n * 100 : n;
  }

  function lineHeight(line) {
    const b = line && line.bbox;
    if (b && Number.isFinite(b.y0) && Number.isFinite(b.y1) && b.y1 > b.y0) return b.y1 - b.y0;
    const words = (line && line.words || []).filter((w) => w.bbox);
    if (words.length) {
      const heights = words.map((w) => w.bbox.y1 - w.bbox.y0).filter((h) => h > 0);
      if (heights.length) return heights.sort((a, b) => a - b)[Math.floor(heights.length / 2)];
    }
    return 12;
  }

  function lineCenter(line) {
    const b = line && line.bbox;
    if (b && Number.isFinite(b.y0) && Number.isFinite(b.y1)) return (b.y0 + b.y1) / 2;
    return 0;
  }

  function lineText(line) {
    return String(line && line.text || "").replace(/\s+/g, " ").trim();
  }

  function lineWords(line) {
    return (line && line.words || []).filter((w) => w.bbox && String(w.text || "").trim());
  }

  function lineBounds(line) {
    const words = lineWords(line);
    if (words.length) {
      return {
        x0: Math.min(...words.map((w) => w.bbox.x0)),
        x1: Math.max(...words.map((w) => w.bbox.x1)),
        y0: Math.min(...words.map((w) => w.bbox.y0)),
        y1: Math.max(...words.map((w) => w.bbox.y1))
      };
    }
    return line && line.bbox ? line.bbox : null;
  }

  function cleanPassportNumber(value) {
    let s = latinDigits(value).toUpperCase();
    s = stripDiacritics(s);
    // Remove common OCR separators but do not silently convert letters into digits.
    s = s.replace(/[^A-Z0-9]/g, "");
    // Passport numbers are normally 5–12 alphanumeric characters.
    return /^[A-Z0-9]{5,12}$/.test(s) ? s : null;
  }

  function passportNumberCandidates(lines, labelLineIndex, labelHit) {
    const out = [];
    const add = (raw, confidence, source) => {
      const value = cleanPassportNumber(raw);
      if (!value) return;
      if (!out.some((x) => x.value === value && x.source === source)) {
        out.push({ value, confidence: realConfidence(confidence), source });
      }
    };

    const labelLine = lines[labelLineIndex];
    const labelHeight = lineHeight(labelLine);
    const labelBounds = lineBounds(labelLine);
    if (!labelBounds) return out;

    // First, inspect text occurring to the right of the passport-number label
    // on the same printed line.
    const words = lineWords(labelLine).sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const labelEndWord = labelHit && Number.isFinite(labelHit.wordEnd) ? labelHit.wordEnd : 0;
    const rightWords = words.slice(labelEndWord);
    if (rightWords.length) {
      const raw = rightWords.map((w) => w.text).join(" ");
      const confidence = rightWords.reduce((sum, w) => sum + realConfidence(w.confidence), 0) / rightWords.length;
      add(raw, confidence, "same-line");
    }

    // Next, inspect nearby lines. A passport number may be printed directly
    // below its label, especially in two-column passport layouts.
    const candidates = lines.map((line, index) => ({ line, index }))
      .filter(({ index, line }) => index !== labelLineIndex && lineBounds(line))
      .map(({ line, index }) => {
        const b = lineBounds(line);
        const vertical = Math.abs(lineCenter(line) - lineCenter(labelLine));
        const horizontal = b.x0 - labelBounds.x0;
        return { line, index, b, vertical, horizontal };
      })
      .filter((x) =>
        x.vertical <= labelHeight * 4.5 &&
        x.horizontal >= -labelHeight * 1.5 &&
        x.horizontal <= labelHeight * 18
      )
      .sort((a, b) => a.vertical - b.vertical);

    for (const candidate of candidates.slice(0, 4)) {
      const text = lineText(candidate.line);
      if (!text || isLabelText(text)) continue;
      const b = candidate.b;
      const words = lineWords(candidate.line);
      const rightOfLabel = words.filter((w) =>
        w.bbox.x0 >= labelBounds.x0 - labelHeight &&
        w.bbox.x0 <= labelBounds.x0 + labelHeight * 18
      );
      const raw = rightOfLabel.length
        ? rightOfLabel.map((w) => w.text).join(" ")
        : text;
      const confidence = rightOfLabel.length
        ? rightOfLabel.reduce((sum, w) => sum + realConfidence(w.confidence), 0) / rightOfLabel.length
        : realConfidence(candidate.line.confidence);
      add(raw, confidence, "nearby-line");
    }

    // Keep only candidates with a plausible passport-number confidence.
    return out.filter((x) => x.confidence >= 35);
  }

  function extractPassportNumber(lines, labelLineIndex, labelHit) {
    const candidates = passportNumberCandidates(lines, labelLineIndex, labelHit);
    if (!candidates.length) return null;

    candidates.sort((a, b) => {
      const sourceScore = (x) => x.source === "same-line" ? 2 : 1;
      return sourceScore(b) - sourceScore(a) || b.confidence - a.confidence;
    });

    const best = candidates[0];
    const conflicts = candidates.filter((x) => x.value !== best.value && x.confidence >= best.confidence - 8);
    if (conflicts.length) {
      return {
        raw: best.value,
        value: null,
        confidence: best.confidence,
        conflict: true,
        candidates
      };
    }

    return {
      raw: best.value,
      value: best.value,
      confidence: best.confidence,
      conflict: false,
      candidates
    };
  }

  function extract(data) {
    const lines = Array.isArray(data)
      ? data
      : data && Array.isArray(data.lines)
        ? data.lines
        : data && data.data && Array.isArray(data.data.lines)
          ? data.data.lines
          : [];

    const found = {};
    const conflicts = {};
    const warnings = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const text = lineText(line);
      if (!text) continue;

      const hits = labelHits(text);
      for (const hit of hits) {
        const key = hit.key;
        if (key === "passport_no") {
          const result = extractPassportNumber(lines, i, hit);
          if (!result) continue;
          if (result.conflict) {
            conflicts[key] = result.candidates;
            warnings.push({
              code: "viz.passport_number_conflict",
              field: key,
              candidates: result.candidates
            });
            continue;
          }
          found[key] = {
            raw: result.raw,
            value: result.value,
            confidence: result.confidence,
            source: result.candidates[0] && result.candidates[0].source
          };
          continue;
        }

        const spec = SPEC.find((x) => x[0] === key);
        if (!spec) continue;
        const type = spec[3];
        const height = lineHeight(line);
        const bounds = lineBounds(line);
        if (!bounds) continue;

        const cell = cellFor(line, bounds.x1, height, 16, null);
        if (cell && cell.raw && !isLabelText(cell.raw)) {
          const value = norm(cell.raw, type);
          if (value) {
            found[key] = {
              raw: cell.raw,
              value,
              confidence: cell.confidence,
              source: "same-line"
            };
            continue;
          }
        }

        // For fields printed on the following line, use nearby geometry.
        const next = lines.slice(i + 1, i + 4)
          .filter((candidate) => lineBounds(candidate))
          .find((candidate) => {
            const vertical = lineCenter(candidate) - lineCenter(line);
            return vertical > 0 && vertical <= height * 4.5 &&
              !isLabelText(lineText(candidate));
          });

        if (next) {
          const raw = lineText(next);
          const value = norm(raw, type);
          if (value) {
            found[key] = {
              raw,
              value,
              confidence: realConfidence(next.confidence),
              source: "next-line"
            };
          }
        }
      }
    }

    return { fields: found, conflicts, warnings };
  }
    const out = [];
    let lastX = null;
    for (let i = start; i < sorted.length; i++) {
      const b = sorted[i].bbox;
      if (out.length) {
        if (b.x0 - lastX > height * 3.5) break;
        if (b.x0 - anchorX > height * maxRightFactor) break;
        if (rightLimit != null && b.x0 >= rightLimit) break;
      }
      out.push(sorted[i]);
      lastX = b.x1;
    }
    if (!out.length) return null;
    const raw = out.map((w) => String(w.text || "").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    if (!raw) return null;
    const confidence = minConfidence(out.map((w) => w.confidence));
    return { raw, confidence, x: out[0].bbox.x0, y: line.bbox.y0, y1: line.bbox.y1 };
  }

  function realConfidence(value) {
    const n = Number(value);
    return value != null && value !== "" && Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
  }
  function minConfidence(values) {
    const known = values.map(realConfidence).filter((v) => v != null);
    return known.length ? Math.min(...known) : null;
  }

  function piecesFor(raw, type) {
    if (type !== "number" && type !== "id") return [raw];
    const out = [raw.replace(/\s+/g, "")];
    for (const token of raw.split(/\s+/)) out.push(token);
    return [...new Set(out)].filter((value) => norm(value, type));
  }

  function extract(data) {
    const candidates = {};
    const fullPattern = SPEC.find(([key]) => key === "full_name")[2];
    const lines = (data?.blocks || []).flatMap((b) => (b.paragraphs || []).flatMap((p) =>
      (p.lines || []).map((line, index) => ({ ...line, next: p.lines[index + 1] }))))
      .filter((l) => l.text?.trim() && !/[<>]/.test(l.text));

    function add(key, raw, confidence, type) {
      raw = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim();
      if (!raw || isLabelText(raw)) return;
      const canonical = norm(raw, type);
      if (!canonical) return;
      (candidates[key] ??= []).push({ raw, confidence: realConfidence(confidence), canonical });
    }

    for (const l of lines) {
      const lineText = l.text.trim();
      let hits = labelHits(lineText);
      if (!hits.length) continue;
      // "Nom complet" / "Nombre completo" is one full-name label, not a
      // surname/forename label as well.
      if (hits.some((hit) => hit.key === "full_name")) {
        hits = hits.filter((hit) => hit.key !== "surname" && hit.key !== "given_names");
      }
      // Bilingual headers often put several labels on one OCR line. Any text
      // after such a line is another label, not the value of the first one.
      const singleHit = hits.length === 1;

      for (const hit of hits) {
        const spec = SPEC.find(([key]) => key === hit.key);
        if (!spec) continue;
        const type = spec[3], key = hit.key;
        const words = lineText.split(/\s+/).filter(Boolean);
        const startWord = hit.wordStart ?? wordIndex(lineText, hit.start);
        const endWord = hit.wordEnd ?? wordIndex(lineText, hit.end);

        // Only a label that starts its OCR line can own the text after it.
        // When a label is embedded among other words, the tail is usually
        // unrelated glyph noise picked up by the general layout mode.
        if (singleHit && startWord === 0 && endWord < words.length) {
          // Text immediately after a label is usually its value. A word that
          // starts far to the right is usually the value of the next column
          // (common on two-column bilingual pages) and must not be borrowed.
          const inlineWord = l.words?.[endWord]?.bbox;
          const labelWordBox = l.words?.[Math.max(0, endWord - 1)]?.bbox;
          const lineHeight = l.bbox ? l.bbox.y1 - l.bbox.y0 : 24;
          const nearInline = !inlineWord || !labelWordBox ||
            inlineWord.x0 - labelWordBox.x1 <= Math.max(60, lineHeight * 6);
          const inline = words.slice(endWord).join(" ").replace(/^[\s:./–-]+/, "").trim();
          if (nearInline && inline && !isLabelText(inline)) add(key, inline, l.confidence ?? 0, type);
        }

        const box = l.bbox;
        if (!box) {
          if (l.next && !isLabelText(l.next.text)) add(key, l.next.text.trim(), l.next.confidence ?? 0, type);
          continue;
        }

        const h = Math.max(8, box.y1 - box.y0);
        const matchedBox = l.words?.[startWord]?.bbox || box;
        const anchorX = matchedBox.x0;
        const nextHit = hits
          .filter((other) => other !== hit && (other.wordStart ?? 0) >= endWord)
          .sort((a, b) => (a.wordStart ?? 0) - (b.wordStart ?? 0))[0];
        const nextBox = nextHit && l.words?.[nextHit.wordStart]?.bbox;
        const rightLimit = nextBox ? nextBox.x0 - h * 0.3 : null;
        const found = [];
        const maxRight = key === "full_name" ? 40 : type === "name" ? 30 : 14;

        for (const v of lines) {
          if (v === l || !v.bbox || isLabelText(v.text)) continue;
          const dy = v.bbox.y0 - box.y0;
          if (dy < h * 0.2 || dy > h * 4.6) continue;
          const cell = cellFor(v, anchorX, h, maxRight, rightLimit);
          if (!cell) continue;
          for (const raw of piecesFor(cell.raw, type)) {
            const canonical = norm(raw, type);
            if (!canonical) continue;
            found.push({ raw, confidence: cell.confidence, canonical, y: cell.y, y1: cell.y1, x: cell.x });
          }
        }
        if (!found.length) {
          // Table-style pages print the value on the same row as its label.
          // Sparse OCR then returns the value as its own line beside the
          // label. Only used when nothing was found below the label, so the
          // usual label-above-value layout is read exactly as before.
          const labelEnd = (l.words?.[Math.max(0, endWord - 1)]?.bbox || box).x1;
          const arabicLabel = ARABIC.test(lineText) && !LATIN.test(stripDiacritics(lineText).toUpperCase());
          const midY = (box.y0 + box.y1) / 2;
          const side = [];
          for (const v of lines) {
            if (v === l || !v.bbox || isLabelText(v.text)) continue;
            const vMid = (v.bbox.y0 + v.bbox.y1) / 2;
            if (Math.abs(vMid - midY) > h * 0.6) continue;
            const gap = arabicLabel ? matchedBox.x0 - v.bbox.x1 : v.bbox.x0 - labelEnd;
            if (gap < -h * 0.3 || gap > h * 18) continue;
            if (rightLimit != null && v.bbox.x0 >= rightLimit) continue;
            const cell = cellFor(v, arabicLabel ? v.bbox.x0 : v.bbox.x0, h, maxRight, rightLimit);
            if (!cell) continue;
            for (const raw of piecesFor(cell.raw, type)) {
              const canonical = norm(raw, type);
              if (canonical) side.push({ raw, confidence: cell.confidence, canonical, y: cell.y, y1: cell.y1, x: cell.x, gap });
            }
          }
          side.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap));
          if (side.length) add(key, side[0].raw, side[0].confidence, type);
          continue;
        }
        found.sort((a, b) => a.y - b.y || a.x - b.x);

        if (type === "name") {
          const group = [found[0]];
          let bottom = found[0].y1;
          for (let i = 1; i < found.length; i++) {
            if (found[i].y - bottom > h * 1.3) break;
            group.push(found[i]);
            bottom = Math.max(bottom, found[i].y1);
          }
          add(key, group.map((value) => value.raw).join(" "),
            minConfidence(group.map((value) => value.confidence)), type);
        } else {
          add(key, found[0].raw, found[0].confidence, type);
        }
      }
    }
    // Passport numbers are frequently printed on the same visual row as a
    // bilingual header, but Tesseract may split the header and the value into
    // separate lines. In that layout the normal label-tail parser can miss
    // the value. Use the label's measured box to find a nearby number-shaped
    // OCR token; never search the whole page or borrow a distant ID/date.
    if (!candidates.passport_no?.length) {
      const passportLabels = lines.filter((line) =>
        labelHits(line.text || "").some((hit) => hit.key === "passport_no") && line.bbox
      );
      const nearby = [];
      for (const label of passportLabels) {
        const lb = label.bbox;
        const lh = Math.max(8, lb.y1 - lb.y0);
        const labelCenterX = (lb.x0 + lb.x1) / 2;
        const labelBottom = lb.y1;
        for (const line of lines) {
          if (line === label || !line.bbox || isLabelText(line.text)) continue;
          const dy = line.bbox.y0 - labelBottom;
          // Passport number is normally immediately below its bilingual label.
          if (dy < -lh * 0.35 || dy > lh * 6.5) continue;
          const words = (line.words || []).filter((w) => w.bbox && String(w.text || "").trim());
          if (!words.length) continue;
          const sorted = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0);
          for (let i = 0; i < sorted.length; i++) {
            for (let count = 1; count <= 3 && i + count <= sorted.length; count++) {
              const group = sorted.slice(i, i + count);
              const raw = group.map((w) => String(w.text || "").trim()).join("");
              const canonical = norm(raw, "number");
              if (!canonical) continue;
              const x0 = group[0].bbox.x0, x1 = group[group.length - 1].bbox.x1;
              const centerX = (x0 + x1) / 2;
              // Keep the candidate in the horizontal neighborhood of the
              // label. This excludes the personal number elsewhere on page.
              if (centerX < lb.x0 - lh * 2 || centerX > lb.x1 + lh * 2) continue;
              const confidence = minConfidence(group.map((w) => w.confidence));
              const verticalPenalty = Math.abs((line.bbox.y0 + line.bbox.y1) / 2 - (lb.y0 + lb.y1) / 2);
              const horizontalPenalty = Math.abs(centerX - labelCenterX) * 0.12;
              nearby.push({
                raw, confidence, canonical,
                rank: verticalPenalty + horizontalPenalty,
                y: line.bbox.y0, x: x0
              });
            }
          }
        }
      }
      nearby.sort((a, b) => a.rank - b.rank || (b.confidence ?? -1) - (a.confidence ?? -1));
      if (nearby.length) {
        const best = nearby[0];
        add("passport_no", best.raw, best.confidence, "number");
      }
    }

    return combine(candidates, true);
  }

  const TYPE = Object.fromEntries(SPEC.map(([key, , , type]) => [key, type]));

  function combine(readings, alreadyGrouped = false) {
    const result = {};
    const source = alreadyGrouped ? readings : Object.fromEntries(SPEC.map(([key]) =>
      [key, (readings || []).map((r) => r?.[key]).filter(Boolean)]));
    for (const [key, values] of Object.entries(source || {})) {
      const ordered = [...(values || [])].sort((a, b) => (!!b.canonical - !!a.canonical) || (b.confidence ?? -1) - (a.confidence ?? -1));
      let best = ordered[0];
      if (!best) continue;
      const type = TYPE[key] || "text";
      // The same name can be read as "AHMED" in one OCR pass and
      // "AHMED IBRAHIM" in another. A shorter compatible reading is not
      // a contradiction, so keep the most complete variant instead of
      // flagging the field for review and losing the extra words.
      if (type === "name") {
        for (const v of ordered) {
          if (!v.canonical || !best.canonical) continue;
          const compatible = v.canonical.includes(best.canonical) || best.canonical.includes(v.canonical);
          if (!compatible) continue;
          if (v.canonical.length > best.canonical.length ||
              (v.canonical.length === best.canonical.length && (v.confidence ?? -1) > (best.confidence ?? -1))) best = v;
        }
      }
       
      const conflict = ordered.some((v) => {
        if (!v.canonical || !best.canonical || v.canonical === best.canonical) return false;
        if (v.confidence == null || v.confidence < 65) return false;
        if (type === "name") {
          if (v.canonical.includes(best.canonical) || best.canonical.includes(v.canonical)) return false;
        }
        return true;
      });
      result[key] = { ...best, conflict };
    }
    return result;
  }
  const SEVERITY = {
    passport_no: "high", dob: "high", expiry: "high", full_name: "medium",
    surname: "medium", given_names: "medium", nationality: "medium", sex: "low",
    personal_no: "medium", issuer: "medium", doc_type: "low",
    issue_date: "low", place_of_birth: "low", place_of_issue: "low", authority: "low"
  };

  function dateDigitDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 99;
    let n = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
    return n;
  }

  /* One field, one verdict.
     match    - equivalent after normalisation
     mismatch - a reliable reading that differs from the MRZ
     review   - the difference may be OCR noise, a spelling variant or an
                uncertain MRZ; a person should look at it
     unread   - nothing usable on the printed page for this field
     info     - the printed value has no MRZ counterpart, or the MRZ side is empty
     "Reliable" means the OCR confidence is a measured value above a threshold;
     an unknown confidence is never treated as reliable. */
  function decide(key, viz, mrz, opts) {
    const type = TYPE[key] || "text";
    const hasMrz = mrz != null && String(mrz).trim() !== "";
    if (!viz || !viz.raw) return { status: "unread", reason: hasMrz || VIZ_ONLY.has(key) ? "notDetected" : "absent" };
    if (VIZ_ONLY.has(key)) return { status: "info", reason: "noMrz" };
    if (!hasMrz) return { status: "info", reason: "mrzEmpty" };
    const conf = realConfidence(viz.confidence);
    const sure = (n) => conf != null && conf >= n;
    if (viz.conflict) return { status: "review", reason: "low" };

    if (type === "date") {
      const candidates = dateCandidates(viz.raw);
      const target = norm(mrz, "date");
      if (target && candidates.includes(target)) return { status: "match", reason: "equal" };
      if (!candidates.length) return { status: "review", reason: "low" };
      if (!sure(55)) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      if (!sure(STRICT.date) && candidates.some((c) => dateDigitDiff(c, target) <= 1)) return { status: "review", reason: "ocr" };
      return { status: "mismatch", reason: "different" };
    }
    if (type === "sex") {
      const left = sexCode(viz.raw), right = sexCode(mrz) || String(mrz || "").toUpperCase();
      if (left && right && left === right) return { status: "match", reason: "equal" };
      if (!left) return { status: "review", reason: "low" };
      if (!sure(55)) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    if (type === "nationality") {
      const code = nationalityCode(viz.raw);
      const want = canonCountry(mrz);
      if (code && canonCountry(code) === want) return { status: "match", reason: "equal" };
      if (code && sure(75) && !opts.uncertainMRZ) return { status: "mismatch", reason: "different" };
      if (!code) {
        const left = norm(viz.raw, "text") || "";
        if (left && want && (left.includes(want) || want.includes(left))) return { status: "match", reason: "equal" };
        return { status: "review", reason: "nationality" };
      }
      return { status: "review", reason: opts.uncertainMRZ ? "mrzUncertain" : "nationality" };
    }
    if (type === "doctype") {
      const left = docTypeCode(viz.raw), right = String(mrz).trim().toUpperCase().slice(0, 1);
      if (!left) return { status: "review", reason: "low" };
      if (left === right) return { status: "match", reason: "equal" };
      if (!sure(70)) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    if (type === "number" || type === "id") {
      const left = norm(viz.raw, type), right = norm(mrz, type);
      if (left && right && left === right) return { status: "match", reason: "equal" };
      if (!left) return { status: "review", reason: "low" };
      if (!right) return { status: "info", reason: "mrzEmpty" };
      if (confusionOnly(left, right)) {
        return sure(STRICT.confusion) && !opts.uncertainMRZ
          ? { status: "mismatch", reason: "different" }
          : { status: "review", reason: "ocr" };
      }
      if (!sure(70)) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      if (editDistance(left, right) <= 1 && !sure(STRICT.number)) return { status: "review", reason: "ocr" };
      return { status: "mismatch", reason: "different" };
    }
    if (type === "name") {
      if (scriptOf(viz.raw) !== "latin" && scriptOf(mrz) === "latin") return { status: "review", reason: "script" };
      if (tokensEqual(viz.raw, mrz)) return { status: "match", reason: "equal" };
      if (spacingOnly(viz.raw, mrz)) return { status: "review", reason: "near" };
      const kind = subsetKind(viz.raw, mrz);
      if (kind === "missing") return { status: "review", reason: "near" };
      if (kind === "extra") {
        if (opts.nameTruncated || !sure(75)) return { status: "review", reason: opts.nameTruncated ? "near" : "low" };
        if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
        return { status: "mismatch", reason: "different" };
      }
      const pair = bestPair(viz.raw, mrz);
      if (pair && pair.total <= 2 && pair.confusableOnly) {
        return sure(STRICT.confusion) && !opts.uncertainMRZ
          ? { status: "mismatch", reason: "different" }
          : { status: "review", reason: "ocr" };
      }
      if (pair && pair.total <= 1) {
        return sure(STRICT.edit) && !opts.uncertainMRZ
          ? { status: "mismatch", reason: "different" }
          : { status: "review", reason: "ocr" };
      }
      if (!sure(60)) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    return { status: "info", reason: "noMrz" };
  }

  function decodeMRZ(report) {
    const lines = report?.lines || [];
    const l1 = String(lines[0] || ""), l2 = String(lines[1] || "");
    const f = report?.fields || {};
    const clean = (v) => String(v == null ? "" : v).replace(/</g, " ").replace(/\s+/g, " ").trim();
    const nameField = l1.slice(5, 44);
    const sexChar = l2[20] || "";
    return {
      doc_type: l1[0] && l1[0] !== "<" ? l1[0] : "",
      doc_subtype: l1[1] && l1[1] !== "<" ? l1[1] : "",
      issuer: f.issuer != null ? f.issuer : clean(l1.slice(2, 5)).replace(/ /g, ""),
      surname: f.surname != null ? f.surname : clean(nameField.split("<<")[0]),
      given_names: f.given_names != null ? f.given_names : clean(nameField.split("<<").slice(1).join(" ")),
      passport_no: f.passport_no != null ? f.passport_no : clean(l2.slice(0, 9)).replace(/ /g, ""),
      nationality: f.nationality != null ? f.nationality : clean(l2.slice(10, 13)).replace(/ /g, ""),
      dob: f.dob || "",
      sex: sexChar === "M" || sexChar === "F" || sexChar === "X" ? sexChar : "",
      expiry: f.expiry || "",
      personal_no: f.personal_no != null ? f.personal_no : clean(l2.slice(28, 42)).replace(/ /g, ""),
      nameTruncated: nameField.length >= 39 && nameField[38] !== "<" && /[A-Z]/.test(nameField[38] || "")
    };
  }

  function compare(readings, fields, options) {
    const opts = typeof options === "boolean" ? { uncertainMRZ: options } : (options || {});
    const decoded = decodeMRZ({ lines: opts.lines || [], fields });
    const sex = opts.sexCode || decoded.sex || (fields?.sex === "ذكر" ? "M" : fields?.sex === "أنثى" ? "F" : "");
    const decideOpts = { ...opts, nameTruncated: !!(opts.nameTruncated ?? decoded.nameTruncated) };
    const mrz = {
      full_name: [decoded.given_names, decoded.surname].filter(Boolean).join(" "),
      surname: decoded.surname || "",
      given_names: decoded.given_names || "",
      passport_no: decoded.passport_no || "",
      personal_no: decoded.personal_no || "",
      doc_type: decoded.doc_type || "",
      issuer: decoded.issuer || "",
      nationality: decoded.nationality || "",
      dob: decoded.dob || "",
      sex,
      expiry: decoded.expiry || ""
    };
    let vizName = readings?.full_name;
    let derived = false;
    if (!vizName && (readings?.surname || readings?.given_names)) {
      const parts = [readings?.given_names, readings?.surname].filter(Boolean);
      vizName = {
        raw: parts.map((x) => x.raw).join(" "),
        confidence: minConfidence(parts.map((x) => x.confidence)),
        canonical: norm(parts.map((x) => x.raw).join(" "), "name"),
        conflict: parts.some((x) => x.conflict)
      };
      derived = true;
    }
    const rows = [];
    for (const def of ROW_DEFS) {
      const key = def.key;
      const viz = key === "full_name" ? vizName : readings?.[key];
      const detected = !!viz?.raw;
      const target = mrz[key] || "";
      const hasMrz = !!String(target).trim();
      if (def.detail && !detected) continue;
      if (!def.core && !def.detail && !detected && !hasMrz) continue;
      const state = decide(key, viz, target, decideOpts);
      const mrzOnly = !VIZ_ONLY.has(key);
      let source = "none";
      if (detected && mrzOnly && hasMrz) source = "both";
      else if (detected) source = "viz";
      else if (hasMrz && mrzOnly) source = "mrz";
      const type = TYPE[key] || "text";
      let vizNormalized = "";
      if (detected) {
        if (type === "date") vizNormalized = dateCandidates(viz.raw)[0] || "";
        else if (type === "sex") vizNormalized = sexCode(viz.raw) || "";
        else if (type === "nationality") vizNormalized = nationalityCode(viz.raw) || "";
        else if (type === "doctype") vizNormalized = docTypeCode(viz.raw) || "";
      }
      rows.push({
        key,
        label: SPEC.find(([k]) => k === key)?.[1] || key,
        viz: viz?.raw || "",
        vizCanonical: viz?.canonical || null,
        vizNormalized: vizNormalized && vizNormalized !== viz.raw ? vizNormalized : "",
        mrz: target,
        confidence: detected ? realConfidence(viz.confidence) : null,
        detected,
        status: state.status,
        reason: state.reason,
        severity: SEVERITY[key] || "low",
        mrzAvailable: mrzOnly,
        mrzPresent: hasMrz && mrzOnly,
        source,
        detail: !!def.detail,
        derivedFromParts: key === "full_name" && derived,
        conflict: !!viz?.conflict
      });
    }
    return rows;
  }

  G.KashefVIZ = {
    extract, compare, combine, decodeMRZ, norm, dateCandidates, nationalityCode, sexCode,
    docTypeCode, canonCountry, nameTokens, scriptOf, editDistance, confusionOnly, SPEC, COMPARE_ORDER, ROW_DEFS,
    _debug: { labelHits, isLabelText, cellFor }
  };
})(typeof globalThis === "object" ? globalThis : window);
                                        
