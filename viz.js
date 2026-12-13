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
    ["place_of_birth", "مكان الميلاد", /\b(?:place\s*of\s*birth|birth\s*place|birthplace|lieu\s*de\s*naissance|lugar\s*de\s*nacimiento|geburtsort)\b|(?:مكان|محل)\s*الميلاد/iu, "text"]
  ];
  const COMPARE_ORDER = ["full_name", "passport_no", "nationality", "dob", "sex", "issue_date", "expiry", "place_of_birth"];
  const VIZ_ONLY = new Set(["issue_date", "place_of_birth"]);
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
  function dateCandidates(value) {
    const s = compact(value).replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
    const out = [];
    const push = (y, m, d) => { const v = iso(y, m, d); if (v && !out.includes(v)) out.push(v); };
    // Dates are often printed on a line that also contains another field or
    // OCR noise, so search inside the text instead of requiring a full match.
    let m;
    const isoRe = /(?:^|\D)(\d{4})[\s/.-]+(\d{1,2})[\s/.-]+(\d{1,2})(?!\d)/g;
    while ((m = isoRe.exec(s))) push(m[1], m[2], m[3]);
    if (out.length) return out;
    const wordRe = /(?:^|\D)(\d{1,2})\s*([A-Z]{3,12})\s*(\d{2,4})(?!\d)/g;
    while ((m = wordRe.exec(s))) {
      const mo = monthNumber(m[2]);
      if (mo) push(fullYear(m[3]), mo, m[1]);
    }
    if (out.length) return out;
    const numericRe = /(?:^|\D)(\d{1,2})[\s/.-]+(\d{1,2})[\s/.-]+(\d{2,4})(?!\d)/g;
    while ((m = numericRe.exec(s))) {
      const y = fullYear(m[3]);
      // International passports print day/month; US passports print month/day.
      // Keep both candidates and let the MRZ decide which one is right.
      push(y, m[2], m[1]);
      push(y, m[1], m[2]);
    }
    return out;
  }
  function norm(value, type) {
    const s = String(value == null ? "" : value).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).trim();
    if (type === "number") {
      const n = stripDiacritics(s).toUpperCase().replace(/[\s.\-]/g, "");
      return /^(?=.*[A-Z0-9])[A-Z0-9]{5,12}$/.test(n) ? n : null;
    }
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
    const n = stripDiacritics(s).toUpperCase().replace(/[.'’<>\-–]/g, " ").replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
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
    const x = nameTokens(a), y = nameTokens(b);
    return x.length > 0 && x.length === y.length && [...x].sort().join(" ") === [...y].sort().join(" ");
  }
  function subset(a, b) {
    const x = nameTokens(a), y = nameTokens(b);
    if (!x.length || !y.length) return false;
    const small = x.length <= y.length ? x : y, big = x.length <= y.length ? y : x;
    return small.every((tok) => big.includes(tok));
  }

  const COUNTRY_ALIASES = {
    EGY: ["EGY", "EGYPT", "EGYPTIAN", "EGYPTE", "EGYPTIEN", "EGYPTIENNE", "AGYPTEN", "AGYPTISCH", "مصر", "مصري", "مصرية"],
    SAU: ["SAU", "SAUDI", "SAUDI ARABIA", "SAUDI ARABIAN", "ARABIE SAOUDITE", "SAOUDIEN", "SAOUDIENNE", "ARABIA SAUDITA", "SAUDITA", "السعودية", "سعودي", "سعودية"],
    ARE: ["ARE", "UAE", "UNITED ARAB EMIRATES", "EMIRATI", "EMIRATIS", "EMIRATS ARABES UNIS", "EMIRATOS ARABES UNIDOS", "VAE", "الإمارات", "الامارات", "إماراتي", "اماراتي"],
    JOR: ["JOR", "JORDAN", "JORDANIAN", "JORDANIE", "JORDANIEN", "JORDANIENNE", "الأردن", "الاردن", "أردني", "اردني"],
    KWT: ["KWT", "KUWAIT", "KUWAITI", "KOWEIT", "KOWEITIEN", "KUWAITI", "الكويت", "كويتي", "كويتية"],
    QAT: ["QAT", "QATAR", "QATARI", "KATAR", "قطر", "قطري", "قطرية"],
    BHR: ["BHR", "BAHRAIN", "BAHRAINI", "BAHREIN", "BAHREINI", "البحرين", "بحريني", "بحرينية"],
    OMN: ["OMN", "OMAN", "OMANI", "OMAN", "عمان", "عماني", "عمانية"],
    SDN: ["SDN", "SUDAN", "SUDANESE", "SOUDAN", "SOUDANAIS", "SUDANES", "السودان", "سوداني", "سودانية"],
    LBY: ["LBY", "LIBYA", "LIBYAN", "LIBYE", "LIBYEN", "LIBIO", "ليبيا", "ليبي", "ليبية"],
    TUN: ["TUN", "TUNISIA", "TUNISIAN", "TUNISIE", "TUNISIEN", "TUNECINO", "تونس", "تونسي", "تونسية"],
    DZA: ["DZA", "ALGERIA", "ALGERIAN", "ALGERIE", "ALGERIEN", "ARGELINO", "الجزائر", "جزائري", "جزائرية"],
    MAR: ["MAR", "MOROCCO", "MOROCCAN", "MAROC", "MAROCAIN", "MAROKKO", "MARROQUI", "المغرب", "مغربي", "مغربية"],
    IRQ: ["IRQ", "IRAQ", "IRAQI", "IRAK", "IRAKIEN", "IRAKISCH", "العراق", "عراقي", "عراقية"],
    SYR: ["SYR", "SYRIA", "SYRIAN", "SYRIE", "SYRIEN", "SIRIO", "سوريا", "سوري", "سورية"],
    LBN: ["LBN", "LEBANON", "LEBANESE", "LIBAN", "LIBANAIS", "LIBANES", "لبنان", "لبناني", "لبنانية"],
    PSE: ["PSE", "PALESTINE", "PALESTINIAN", "PALESTINIEN", "PALESTINO", "فلسطين", "فلسطيني", "فلسطينية"],
    YEM: ["YEM", "YEMEN", "YEMENI", "JEMEN", "YEMENITE", "اليمن", "يمني", "يمنية"],
    TUR: ["TUR", "TURKEY", "TURKISH", "TURKIYE", "TURC", "TURQUE", "TURCO", "TURKISCH", "تركيا", "تركي", "تركية"],
    FRA: ["FRA", "FRANCE", "FRENCH", "FRANCAIS", "FRANCAISE", "FRANCES", "FRANCESA", "FRANZOSE", "FRANZOSISCH", "فرنسا", "فرنسي", "فرنسية"],
    GBR: ["GBR", "UK", "UNITED KINGDOM", "BRITAIN", "BRITISH", "BRITANNIQUE", "BRITANICO", "BRITISCH", "بريطانيا", "بريطاني", "بريطانية"],
    USA: ["USA", "US", "UNITED STATES", "UNITED STATES OF AMERICA", "AMERICAN", "ETATS UNIS", "ESTADOS UNIDOS", "AMERIKANISCH", "أمريكا", "امريكا", "أمريكي", "امريكي"],
    DEU: ["DEU", "D", "GERMANY", "GERMAN", "ALLEMAGNE", "ALLEMAND", "ALEMANIA", "ALEMAN", "DEUTSCHLAND", "DEUTSCH", "ألمانيا", "المانيا", "ألماني", "الماني"],
    ITA: ["ITA", "ITALY", "ITALIAN", "ITALIE", "ITALIEN", "ITALIA", "ITALIANO", "إيطاليا", "ايطاليا", "إيطالي", "ايطالي"],
    ESP: ["ESP", "SPAIN", "SPANISH", "ESPAGNE", "ESPAGNOL", "ESPANA", "ESPANOL", "SPANIEN", "SPANISCH", "إسبانيا", "اسبانيا", "إسباني", "اسباني"],
    CAN: ["CAN", "CANADA", "CANADIAN", "CANADIEN", "CANADIENSE", "KANADISCH", "كندا", "كندي", "كندية"],
    CHN: ["CHN", "CHINA", "CHINESE", "CHINE", "CHINOIS", "CHINO", "CHINA", "CHINESISCH", "الصين", "صيني", "صينية"],
    IND: ["IND", "INDIA", "INDIAN", "INDE", "INDIEN", "INDIO", "INDISCH", "الهند", "هندي", "هندية"],
    UTO: ["UTO", "UTOPIA", "UTOPIAN", "ICAO", "SPECIMEN"]
  };

  function sexCode(value) {
    const s = compact(value).replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
    if (!s) return null;
    if (/(^| )(F|FEMALE|WOMAN|FEMME|FEMININ|FEMENINO|MUJER|WEIBLICH|أنثى|انثى|أنثوية)( |$)/.test(s)) return "F";
    if (/(^| )(M|MALE|MAN|HOMME|MASCULIN|MASCULINO|HOMBRE|MANNLICH|ذكر|ذكور)( |$)/.test(s)) return "M";
    if (/(^| )(X|UNSPECIFIED|غير محدد)( |$)/.test(s)) return "X";
    // The printed sex cell is one character; OCR often keeps a trailing
    // punctuation mark ("M8.", "F,"), so accept it only at the cell start.
    if (/^F(?:\b|[^A-Z])/.test(s)) return "F";
    if (/^M(?:\b|[^A-Z])/.test(s)) return "M";
    if (/^X(?:\b|[^A-Z])/.test(s)) return "X";
    return null;
  }

  function nationalityCode(value) {
    const n = compact(value).replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
    if (!n) return null;
    if (/^[A-Z]{3}$/.test(n) && (!G.MRZEngine || G.MRZEngine.isCountry(n))) return n;
    const padded = " " + n + " ";
    for (const [code, list] of Object.entries(COUNTRY_ALIASES)) {
      for (const alias of list) {
        const a = compact(alias);
        if (a && (n === a || padded.includes(" " + a + " "))) return code;
      }
    }
    return null;
  }

  // Label spellings seen in real passport specimens and common OCR errors.
  // These are additional to the regex table above; keeping both preserves the
  // multilingual coverage while making the geometry extraction tolerant of a
  // few misread letters in a label ("Full fame", "Plece Of Birth").
  const LABEL_ALIASES = {
    passport_no: ["passport no", "passport number", "passport nr", "document no", "document number", "no du passeport", "numero du passeport", "numero de passeport", "passnummer", "reisepassnummer"],
    surname: ["surname", "family name", "last name", "nom", "nom de famille", "apellido", "apellidos", "familienname", "nachname"],
    given_names: ["given names", "given name", "first names", "first name", "forenames", "forename", "prenom", "prenoms", "nombres", "vorname", "vornamen"],
    full_name: ["full name", "full names", "nom complet", "nombre completo"],
    dob: ["date of birth", "birth date", "date de naissance", "fecha de nacimiento", "geburtsdatum"],
    sex: ["sex", "sexe", "sexo", "geschlecht"],
    nationality: ["nationality", "nationalite", "nacionalidad", "staatsangehorigkeit"],
    issue_date: ["date of issue", "issue date", "date de delivrance", "fecha de expedicion", "ausstellungsdatum"],
    expiry: ["date of expiry", "date of expiration", "expiry date", "expiration date", "valid until", "date d expiration", "fecha de caducidad", "fecha de vencimiento", "gultig bis", "ablaufdatum"],
    place_of_birth: ["place of birth", "birth place", "birthplace", "lieu de naissance", "lugar de nacimiento", "geburtsort"]
  };

  function labelWord(value) {
    return stripDiacritics(value).toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, "");
  }
  // Compare a candidate label window with an alias as one string. Per-token
  // distance is too permissive on short words (German "vorname" would match
  // English "surname" with two edits), so require a high whole-string
  // similarity and a similar length before accepting an OCR misreading.
  function labelSimilarity(a, b) {
    if (a === b) return 1;
    const longest = Math.max(a.length, b.length);
    if (longest < 4) return 0;
    return 1 - editDistance(a, b) / longest;
  }
  function fuzzyLabelHits(text) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const tokens = words.map(labelWord);
    const out = [];
    for (const [key, aliases] of Object.entries(LABEL_ALIASES)) {
      for (const alias of aliases) {
        const want = alias.split(/\s+/).map(labelWord).filter(Boolean);
        if (!want.length) continue;
        const wantText = want.join("");
        for (let i = 0; i + want.length <= tokens.length; i++) {
          const gotText = tokens.slice(i, i + want.length).join("");
          if (!gotText) continue;
          if (gotText === wantText) {
            out.push({ key, wordStart: i, wordEnd: i + want.length });
            continue;
          }
          const shortest = Math.min(gotText.length, wantText.length);
          const longest = Math.max(gotText.length, wantText.length);
          if (shortest / longest < 0.75) continue;
          if (labelSimilarity(gotText, wantText) < 0.8) continue;
          out.push({ key, wordStart: i, wordEnd: i + want.length });
        }
      }
    }
    return out;
  }
  function regexLabelHits(text) {
    const out = [];
    for (const [key, , pattern] of SPEC) {
      const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
      const re = new RegExp(pattern.source, flags);
      let m;
      while ((m = re.exec(text))) {
        out.push({ key, start: m.index, end: m.index + m[0].length });
        if (!m[0]) re.lastIndex++;
      }
    }
    return out;
  }
  function wordIndex(text, charIndex) {
    return String(text).slice(0, Math.max(0, charIndex)).trim().split(/\s+/).filter(Boolean).length;
  }
  function labelHits(text) {
    const out = regexLabelHits(text).map((hit) => ({
      ...hit,
      wordStart: wordIndex(text, hit.start),
      wordEnd: wordIndex(text, hit.end)
    }));
    for (const hit of fuzzyLabelHits(text)) {
      if (out.some((existing) => existing.key === hit.key)) continue;
      out.push(hit);
    }
    return out.sort((a, b) => (a.wordStart ?? 0) - (b.wordStart ?? 0));
  }
  function isLabelText(value) {
    const text = String(value == null ? "" : value).trim();
    return !!text && labelHits(text).length > 0;
  }

  function cellFor(line, anchorX, height, maxRightFactor, rightLimit) {
    const words = (line.words || []).filter((w) => w.bbox && String(w.text || "").trim());
    const rawText = String(line.text || "").replace(/\s+/g, " ").trim();
    if (!words.length) {
      const b = line.bbox;
      if (!b || Math.abs(b.x0 - anchorX) > height * 8) return null;
      return { raw: rawText, confidence: Number(line.confidence) || 0, x: b.x0, y: b.y0, y1: b.y1 };
    }
    const sorted = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0);
    let start = sorted.findIndex((w) => w.bbox.x0 >= anchorX - height * 2.5 && w.bbox.x0 <= anchorX + height * 9);
    if (start < 0) return null;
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
    const confidence = Math.min(...out.map((w) => Number(w.confidence) || 0));
    return { raw, confidence, x: out[0].bbox.x0, y: line.bbox.y0, y1: line.bbox.y1 };
  }

  function piecesFor(raw, type) {
    if (type !== "number") return [raw];
    const out = [raw.replace(/\s+/g, "")];
    for (const token of raw.split(/\s+/)) out.push(token);
    return [...new Set(out)].filter((value) => norm(value, "number"));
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
      (candidates[key] ??= []).push({
        raw,
        confidence: Math.max(0, Math.min(100, Number(confidence) || 0)),
        canonical
      });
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
        if (!found.length) continue;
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
            Math.min(...group.map((value) => value.confidence)), type);
        } else {
          add(key, found[0].raw, found[0].confidence, type);
        }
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
      const ordered = [...(values || [])].sort((a, b) => (!!b.canonical - !!a.canonical) || b.confidence - a.confidence);
      let best = ordered[0];
      if (!best) continue;
      const type = TYPE[key] || "text";
      // The same name can be read as "AHMED" in one OCR pass and
      // "AHMED IBRAHIM" in another. A shorter compatible reading is not a
      // contradiction, so keep the most complete variant instead of flagging
      // the field for review and losing the extra words.
      if (type === "name") {
        for (const v of ordered) {
          if (!v.canonical || !best.canonical) continue;
          const compatible = v.canonical.includes(best.canonical) || best.canonical.includes(v.canonical);
          if (!compatible) continue;
          if (v.canonical.length > best.canonical.length ||
              (v.canonical.length === best.canonical.length && v.confidence > best.confidence)) best = v;
        }
      }
      const conflict = ordered.some((v) => {
        if (!v.canonical || !best.canonical || v.canonical === best.canonical) return false;
        if (v.confidence < 65) return false;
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
    issue_date: "low", place_of_birth: "low"
  };

  function decide(key, viz, mrz, opts) {
    const type = TYPE[key] || "text";
    if (!viz || !viz.raw) return { status: "unread", reason: "notDetected" };
    if (VIZ_ONLY.has(key)) return { status: "info", reason: "noMrz" };
    if (!mrz) return { status: "info", reason: "noMrz" };
    const conf = Number(viz.confidence) || 0;
    if (viz.conflict) return { status: "review", reason: "low" };

    if (type === "date") {
      const candidates = dateCandidates(viz.raw);
      const target = norm(mrz, "date");
      if (target && candidates.includes(target)) return { status: "match", reason: "equal" };
      if (!candidates.length) return { status: "review", reason: "low" };
      if (conf < 55) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    if (type === "sex") {
      const left = sexCode(viz.raw), right = sexCode(mrz) || String(mrz || "").toUpperCase();
      if (left && right && left === right) return { status: "match", reason: "equal" };
      if (!left) return { status: "review", reason: "low" };
      if (conf < 55) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    if (key === "nationality") {
      const code = nationalityCode(viz.raw);
      if (code && code === mrz) return { status: "match", reason: "equal" };
      if (code && conf >= 75 && !opts.uncertainMRZ) return { status: "mismatch", reason: "different" };
      if (!code) {
        const left = norm(viz.raw, "text") || "";
        if (left && (left.includes(mrz) || mrz.includes(left))) return { status: "match", reason: "equal" };
        return { status: "review", reason: "nationality" };
      }
      return { status: "review", reason: opts.uncertainMRZ ? "mrzUncertain" : "nationality" };
    }
    if (type === "number") {
      const left = norm(viz.raw, "number"), right = norm(mrz, "number");
      if (left && right && left === right) return { status: "match", reason: "equal" };
      if (left && right && confusionOnly(left, right)) return { status: "review", reason: "ocr" };
      if (!left) return { status: "review", reason: "low" };
      if (conf < 70) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    if (type === "name") {
      if (scriptOf(viz.raw) !== "latin" && scriptOf(mrz) === "latin") return { status: "review", reason: "script" };
      if (tokensEqual(viz.raw, mrz)) return { status: "match", reason: "equal" };
      if (subset(viz.raw, mrz)) return { status: "review", reason: "near" };
      if (tokenDistance(viz.raw, mrz) <= 1) return { status: "review", reason: "ocr" };
      if (conf < 60) return { status: "review", reason: "low" };
      if (opts.uncertainMRZ) return { status: "review", reason: "mrzUncertain" };
      return { status: "mismatch", reason: "different" };
    }
    return { status: "info", reason: "noMrz" };
  }

  function compare(readings, fields, options) {
    const opts = typeof options === "boolean" ? { uncertainMRZ: options } : (options || {});
    const sex = opts.sexCode || (fields?.sex === "ذكر" ? "M" : fields?.sex === "أنثى" ? "F" : "");
    const mrz = {
      full_name: [fields?.given_names, fields?.surname].filter(Boolean).join(" "),
      passport_no: fields?.passport_no || "",
      nationality: fields?.nationality || "",
      dob: fields?.dob || "",
      sex,
      expiry: fields?.expiry || ""
    };
    let vizName = readings?.full_name;
    let derived = false;
    if (!vizName && (readings?.surname || readings?.given_names)) {
      const parts = [readings?.given_names, readings?.surname].filter(Boolean);
      vizName = {
        raw: parts.map((x) => x.raw).join(" "),
        confidence: Math.min(...parts.map((x) => Number(x.confidence) || 0)),
        canonical: norm(parts.map((x) => x.raw).join(" "), "name"),
        conflict: parts.some((x) => x.conflict)
      };
      derived = true;
    }
    const rows = COMPARE_ORDER.map((key) => {
      const type = TYPE[key] || "text";
      const viz = key === "full_name" ? vizName : readings?.[key];
      const target = mrz[key] || "";
      const state = decide(key, viz, target, opts);
      return {
        key,
        label: SPEC.find(([k]) => k === key)?.[1] || key,
        viz: viz?.raw || "",
        vizCanonical: viz?.canonical || null,
        mrz: target,
        confidence: viz ? Math.max(0, Math.min(100, Number(viz.confidence) || 0)) : null,
        detected: !!viz?.raw,
        status: state.status,
        reason: state.reason,
        severity: SEVERITY[key] || "low",
        mrzAvailable: !VIZ_ONLY.has(key),
        derivedFromParts: key === "full_name" && derived,
        conflict: !!viz?.conflict
      };
    });
    return rows;
  }

  G.KashefVIZ = {
    extract, compare, combine, norm, dateCandidates, nationalityCode, sexCode,
    nameTokens, scriptOf, editDistance, confusionOnly, SPEC, COMPARE_ORDER,
    _debug: { labelHits, isLabelText, cellFor }
  };
})(typeof globalThis === "object" ? globalThis : window);
