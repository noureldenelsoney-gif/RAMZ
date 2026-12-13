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
  // Rows shown in the comparison table. "core" rows are always listed (their
  // absence is itself information); the others appear when either side has a
  // value. "detail" rows split the full name and never add to the score.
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
  // OCR often reads digits inside a date as look-alike letters (O for 0, I or
  // l for 1, S for 5, B for 8, Z for 2, G for 6). Only tokens that are made
  // of digit-like glyphs and contain at least one real digit are repaired, so
  // month names such as "SEP" or "OCT" are never rewritten.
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
    // Two-digit years are ambiguous (49 is 1949 or 2049). Offer both and let
    // the MRZ decide which one is right instead of guessing.
    const pushYear = (yy, m, d) => {
      if (String(yy).length >= 3) { push(yy, m, d); return; }
      push(2000 + Number(yy), m, d); push(1900 + Number(yy), m, d);
    };
    // Dates are often printed on a line that also contains another field or
    // OCR noise, so search inside the text instead of requiring a full match.
    let m;
    const isoRe = /(?:^|\D)(\d{4})[\s/.-]+(\d{1,2})[\s/.-]+(\d{1,2})(?!\d)/g;
    while ((m = isoRe.exec(s))) push(m[1], m[2], m[3]);
    if (out.length) return out;
    // "12 MAR / MAR 90", "12 MAR/MAR 1990": bilingual passports repeat the
    // month name; the second month name is a translation, not a new date.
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
    // Month first with a name ("MAR 12 1990", US style long dates).
    const monthFirstRe = /(?:^|\D)([A-Z]{3,12})\s*(\d{1,2})\s*,?\s*(\d{4})(?!\d)/g;
    while ((m = monthFirstRe.exec(s))) {
      const mo = monthNumber(m[1]);
      if (mo) push(m[3], mo, m[2]);
    }
    if (out.length) return out;
    const numericRe = /(?:^|\D)(\d{1,2})[\s/.-]+(\d{1,2})[\s/.-]+(\d{2,4})(?!\d)/g;
    while ((m = numericRe.exec(s))) {
      // International passports print day/month; US passports print month/day.
      // Keep both candidates and let the MRZ decide which one is right.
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
    // A token such as "I2" is a day misread, so the repaired reading goes
    // first; the literal reading stays as a fallback candidate.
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
    // ICAO drops apostrophes ("O'BRIEN" -> "OBRIEN") and turns hyphens and
    // dots into word breaks, so mirror that before comparing.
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
  // ICAO allows an umlaut to be written as the bare vowel or with an "E"
  // (Müller -> MULLER or MUELLER). Offer both spellings when comparing.
  function nameForms(value) {
    const text = String(value == null ? "" : value);
    const forms = [nameTokens(text)];
    if (/[ÄÖÜäöüß]/.test(text)) {
      const expanded = text.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")
        .replace(/Ä/g, "AE").replace(/Ö/g, "OE").replace(/Ü/g, "UE").replace(/ß/g, "ss");
      forms.push(nameTokens(expanded));
    }
    return forms;
  }
  // Pair every printed token with its closest unused MRZ token and report how
  // far apart the names are and whether every difference is a pair of glyphs
  // that OCR commonly confuses.
  function pairNames(a, b) {
    const x = nameTokens(a), y = nameTokens(b);
    if (!x.length || x.length !== y.length) return null;
    const used = new Set();
    let total = 0, confusableOnly = true;
    for (const tok of x) {
      let best = null;
      y.forEach((other, i) => {
        if (used.has(i)) return;
        const d = editDistance(tok, other);
        if (!best || d < best.d) best = { d, i, other };
      });
      used.add(best.i);
      total += best.d;
      if (best.d && !confusionOnly(tok, best.other)) confusableOnly = false;
    }
    return { total, confusableOnly };
  }
  function bestPair(a, b) {
    let best = null;
    for (const x of nameForms(a)) for (const y of nameForms(b)) {
      const r = pairNames(x.join(" "), y.join(" "));
      if (r && (!best || r.total < best.total)) best = r;
    }
    return best;
  }
  function spacingOnly(a, b) {
    return nameForms(a).some((x) => nameForms(b).some((y) =>
      x.length !== y.length && x.length && y.length && x.join("") === y.join("")));
  }
  // "missing": the printed name lacks words the MRZ has (often OCR cutting a
  // line short). "extra": the printed name has words the MRZ does not.
  function subsetKind(printed, mrz) {
    const x = nameTokens(printed), y = nameTokens(mrz);
    if (!x.length || !y.length || x.length === y.length) return null;
    if (x.length < y.length && x.every((tok) => y.includes(tok))) return "missing";
    if (y.length < x.length && y.every((tok) => x.includes(tok))) return "extra";
    return null;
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

  function docTypeCode(value) {
    const n = compact(value).replace(/[^A-Z\u0600-\u06FF ]/g, " ").replace(/\s+/g, " ").trim();
    if (!n) return null;
    if (/^(?:P[A-Z]?|PASSPORT|PASSEPORT|PASAPORTE|REISEPASS|جواز سفر|جواز)$/.test(n)) return "P";
    return null;
  }
  // The MRZ writes Germany as the single letter D; every other state uses
  // its three-letter code. Compare them on one footing.
  function canonCountry(code) {
    const c = String(code || "").replace(/</g, "").toUpperCase();
    return c === "D" ? "DEU" : c;
  }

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
    place_of_birth: ["place of birth", "birth place", "birthplace", "lieu de naissance", "lugar de nacimiento", "geburtsort"],
    personal_no: ["personal no", "personal number", "personal id", "national id", "national id no", "national number", "id number", "numero personnel", "personliche nummer"],
    doc_type: ["passport type", "document type", "type of document", "type de document", "tipo de documento", "dokumentart"],
    issuer: ["country code", "code of issuing state", "code of issuing country", "issuing state", "issuing country", "code du pays", "codigo del pais", "landercode"],
    place_of_issue: ["place of issue", "lieu de delivrance", "lugar de expedicion", "ausstellungsort"],
    authority: ["issuing authority", "authority", "autorite", "autoridad", "behorde"]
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
    out.sort((a, b) => (a.wordStart ?? 0) - (b.wordStart ?? 0));
    // Neighbouring labels can share a word ("Place of Birth" / "Birth Date").
    // The longer label is the real one; the overlapped shorter hit is dropped.
    const span = (h) => (h.wordEnd ?? 0) - (h.wordStart ?? 0);
    return out.filter((h) => !out.some((o) => o !== h && o.key !== h.key &&
      (o.wordStart ?? 0) < (h.wordEnd ?? 0) && (h.wordStart ?? 0) < (o.wordEnd ?? 0) &&
      (span(o) > span(h) || (span(o) === span(h) && (o.wordStart ?? 0) < (h.wordStart ?? 0)))));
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
      return { raw: rawText, confidence: realConfidence(line.confidence), x: b.x0, y: b.y0, y1: b.y1 };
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
      // "AHMED IBRAHIM" in another. A shorter compatible reading is not a
      // contradiction, so keep the most complete variant instead of flagging
      // the field for review and losing the extra words.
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
      // One digit apart at middling confidence is how an OCR misread looks.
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
        // Only look-alike glyphs differ (0/O, 1/I, 8/B ...). That is normally
        // an OCR misread, but a very confident reading of a different glyph
        // is exactly what a hand-altered digit looks like.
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
        // The MRZ name field holds 39 characters. When it is full, longer
        // printed names are legitimately cut; otherwise extra words on the
        // printed page are a real difference.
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

  // Read every field the MRZ carries, the way ICAO Doc 9303 lays it out.
  // Values come from the engine's parsed report; anything the engine did not
  // return is read straight from the two lines. Nothing is invented: an empty
  // field stays empty.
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
      // A name that uses all 39 positions may have been cut by the MRZ.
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
