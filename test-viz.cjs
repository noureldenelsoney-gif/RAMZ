"use strict";
/* Tests for printed-data (VIZ) extraction, MRZ decoding and the field-by-field
   comparison. OCR output is simulated with the same structure Tesseract returns
   (blocks > paragraphs > lines > words with bounding boxes and confidences), so
   these run in plain Node with no browser. */
const assert = require("assert");
const E = require("../engine.js");
require("../viz.js");
const V = globalThis.KashefVIZ;
const today = new Date(Date.UTC(2026, 11, 11));

let failures = 0;
function test(name, fn) {
  try { fn(); console.log("PASS", name); }
  catch (e) { failures++; console.log("FAIL", name, "-", e.message); }
}

// ---------- simulated OCR page ----------
const CH = 14, LH = 26; // glyph width and line height in px
function line(text, x, y, conf) {
  const words = [];
  let cx = x;
  for (const w of text.split(" ")) {
    const width = w.length * CH;
    words.push({ text: w, confidence: conf, bbox: { x0: cx, y0: y, x1: cx + width, y1: y + LH } });
    cx += width + CH;
  }
  return { text, confidence: conf, bbox: { x0: x, y0: y, x1: cx - CH, y1: y + LH }, words };
}
function page(lines) {
  return { blocks: [{ paragraphs: [{ lines }] }] };
}
// layout A: every label sits above its value (typical ICAO data page)
function layoutA(v, conf = 92) {
  const rows = [];
  let y = 40;
  const put = (label, value, x = 40) => {
    rows.push(line(label, x, y, 95));
    if (value != null) rows.push(line(value, x, y + 34, conf));
    y += 90;
  };
  put("Surname", v.surname);
  put("Given names", v.given);
  put("Passport No", v.passport);
  put("Personal No", v.personal);
  put("Nationality", v.nationality);
  put("Date of birth", v.dob);
  put("Sex", v.sex);
  put("Date of issue", v.issue);
  put("Date of expiry", v.expiry);
  put("Place of birth", v.pob);
  put("Authority", v.authority);
  return page(rows);
}
// layout B: label and value on the same row, value printed as its own OCR line
function layoutB(v, conf = 92) {
  const rows = [];
  let y = 40;
  const put = (label, value) => {
    rows.push(line(label, 40, y, 95));
    if (value != null) rows.push(line(value, 420, y, conf));
    y += 50;
  };
  put("Surname", v.surname);
  put("Given names", v.given);
  put("Passport No", v.passport);
  put("Nationality", v.nationality);
  put("Date of birth", v.dob);
  put("Sex", v.sex);
  put("Date of expiry", v.expiry);
  return page(rows);
}
// layout C: "Label: value" on a single line
function layoutC(v, conf = 92) {
  const rows = [];
  let y = 40;
  const put = (label, value) => { rows.push(line(`${label}: ${value}`, 40, y, conf)); y += 40; };
  put("Surname", v.surname);
  put("Given names", v.given);
  put("Passport No", v.passport);
  put("Nationality", v.nationality);
  put("Date of birth", v.dob);
  put("Sex", v.sex);
  put("Date of expiry", v.expiry);
  return page(rows);
}

const SPECIMEN = {
  l1: "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
  l2: "L898902C36UTO7408122F1204159ZE184226B<<<<<10"
};
const GOOD = {
  surname: "ERIKSSON", given: "ANNA MARIA", passport: "L898902C3", personal: "ZE184226B",
  nationality: "UTO", dob: "12 AUG 1974", sex: "F", issue: "16 APR 2002", expiry: "15 APR 2012",
  pob: "ZENITH", authority: "MINISTRY OF INTERIOR"
};
const report = E.check(SPECIMEN.l1, SPECIMEN.l2, "text", null, today);

function run(values, opts) {
  const o = opts || {};
  const layout = (o.layout || layoutA)(values, o.conf);
  const readings = V.extract(layout);
  const rows = V.compare(readings, report.fields, { lines: report.lines, uncertainMRZ: !!o.uncertainMRZ });
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  return { readings, rows, by };
}

// ---------- MRZ decoding ----------
test("MRZ decoder returns every ICAO field of the specimen", () => {
  const d = V.decodeMRZ(report);
  assert.equal(d.doc_type, "P");
  assert.equal(d.issuer, "UTO");
  assert.equal(d.surname, "ERIKSSON");
  assert.equal(d.given_names, "ANNA MARIA");
  assert.equal(d.passport_no, "L898902C3");
  assert.equal(d.nationality, "UTO");
  assert.equal(d.dob, "1974-08-12");
  assert.equal(d.sex, "F");
  assert.equal(d.expiry, "2012-04-15");
  assert.equal(d.personal_no, "ZE184226B");
});
test("MRZ decoder leaves an empty personal number empty", () => {
  const r = E.check(...E.randomMrz().map((s) => s), "text", null, today);
  const lines = r.lines.slice();
  const d = V.decodeMRZ({ lines, fields: { ...r.fields, personal_no: "" } });
  assert.equal(d.personal_no, "");
});

// ---------- full extraction in three layouts ----------
for (const [name, layout] of [["label above value", layoutA], ["label beside value", layoutB], ["label: value inline", layoutC]]) {
  test(`all core fields extracted and matched (${name})`, () => {
    const { by } = run(GOOD, { layout });
    for (const key of ["full_name", "passport_no", "nationality", "dob", "sex", "expiry"]) {
      assert.ok(by[key], "row missing: " + key);
      assert.ok(by[key].detected, "not detected: " + key + " -> " + JSON.stringify(by[key]));
      assert.equal(by[key].status, "match", `${key}: ${by[key].status}/${by[key].reason} viz=${by[key].viz} mrz=${by[key].mrz}`);
    }
  });
}
test("optional printed fields are read and kept VIZ-only", () => {
  const { by } = run(GOOD);
  assert.equal(by.personal_no.status, "match");
  assert.equal(by.issue_date.viz, "16 APR 2002");
  assert.equal(by.issue_date.status, "info");
  assert.equal(by.issue_date.source, "viz");
  assert.equal(by.issue_date.mrzPresent, false);
  assert.equal(by.place_of_birth.viz, "ZENITH");
  assert.equal(by.place_of_birth.status, "info");
  assert.equal(by.authority.viz, "MINISTRY OF INTERIOR");
});
test("rows that exist on both sides are marked as such", () => {
  const { by } = run(GOOD);
  assert.equal(by.dob.source, "both");
  assert.equal(by.passport_no.source, "both");
  assert.equal(by.issue_date.source, "viz");
});
test("surname and given names also get their own detail rows", () => {
  const { by } = run(GOOD);
  assert.equal(by.surname.detail, true);
  assert.equal(by.given_names.detail, true);
  assert.equal(by.surname.status, "match");
  assert.equal(by.given_names.status, "match");
  assert.equal(by.full_name.derivedFromParts, true);
});

// ---------- nothing is invented ----------
test("fields the OCR could not read are not-available, never mismatches", () => {
  const { by } = run({ ...GOOD, passport: null, dob: null, nationality: null });
  for (const key of ["passport_no", "dob", "nationality"]) {
    assert.equal(by[key].status, "unread", key);
    assert.equal(by[key].detected, false);
    assert.equal(by[key].confidence, null, "no fabricated confidence for " + key);
    assert.equal(by[key].viz, "");
    assert.equal(by[key].mrzPresent, true);
    assert.equal(by[key].source, "mrz");
  }
});
test("no OCR confidence is made up when the engine gives none", () => {
  const data = layoutA(GOOD);
  for (const l of data.blocks[0].paragraphs[0].lines) {
    delete l.confidence;
    for (const w of l.words) delete w.confidence;
  }
  const rows = V.compare(V.extract(data), report.fields, { lines: report.lines });
  for (const r of rows) if (r.detected) assert.equal(r.confidence, null, r.key);
  // without a measured confidence a difference is never called a mismatch
  const tampered = V.compare(V.extract((() => {
    const d = layoutA({ ...GOOD, dob: "12 AUG 1979" });
    for (const l of d.blocks[0].paragraphs[0].lines) { delete l.confidence; for (const w of l.words) delete w.confidence; }
    return d;
  })()), report.fields, { lines: report.lines });
  assert.notEqual(tampered.find((r) => r.key === "dob").status, "mismatch");
});
test("a manual MRZ entry (no printed data) yields only not-available rows", () => {
  const rows = V.compare({}, report.fields, { lines: report.lines });
  assert.ok(rows.length >= 6);
  for (const r of rows) assert.ok(["unread", "info"].includes(r.status), r.key + " " + r.status);
  assert.ok(!rows.some((r) => r.status === "mismatch"));
});
test("MRZ-only fields are listed when the MRZ carries them", () => {
  const rows = V.compare({}, report.fields, { lines: report.lines });
  const keys = rows.map((r) => r.key);
  for (const k of ["personal_no", "doc_type", "issuer"]) assert.ok(keys.includes(k), "missing row " + k);
  assert.equal(rows.find((r) => r.key === "issuer").mrz, "UTO");
  assert.equal(rows.find((r) => r.key === "doc_type").mrz, "P");
});

// ---------- modified printed data is detected ----------
const TAMPERS = [
  ["date of birth digit", { dob: "12 AUG 1979" }, "dob"],
  ["date of birth day", { dob: "13 AUG 1974" }, "dob"],
  ["expiry year", { expiry: "15 APR 2022" }, "expiry"],
  ["expiry month", { expiry: "15 JUL 2012" }, "expiry"],
  ["passport number digit", { passport: "L898902C4" }, "passport_no"],
  ["passport number letter", { passport: "K898902C3" }, "passport_no"],
  ["surname letter", { surname: "ERIKSSEN" }, "full_name"],
  ["given name changed", { given: "ANNA LAURA" }, "full_name"],
  ["extra given name", { given: "ANNA MARIA LOUISE" }, "full_name"],
  ["nationality", { nationality: "EGY" }, "nationality"],
  ["sex", { sex: "M" }, "sex"],
  ["personal number", { personal: "ZE184226C" }, "personal_no"]
];
for (const [label, change, key] of TAMPERS) {
  for (const [lname, layout] of [["A", layoutA], ["B", layoutB], ["C", layoutC]]) {
    if (lname !== "A" && key === "personal_no") continue; // personal no only in layout A
    test(`printed ${label} changed, MRZ untouched -> mismatch (${lname})`, () => {
      const { by } = run({ ...GOOD, ...change }, { layout });
      assert.equal(by[key].status, "mismatch", `${key}: ${by[key].status}/${by[key].reason} viz=${by[key].viz} mrz=${by[key].mrz}`);
    });
  }
}
test("nothing is flagged when printed data equals the MRZ", () => {
  const { rows } = run(GOOD);
  assert.deepEqual(rows.filter((r) => r.status === "mismatch" || r.status === "review").map((r) => r.key), []);
});

// ---------- OCR errors are not passport discrepancies ----------
test("a low-confidence difference is manual review, not mismatch", () => {
  for (const change of [{ dob: "12 AUG 1979" }, { passport: "L898902C4" }, { surname: "ERIKSSEN" }, { nationality: "EGY" }]) {
    const { rows } = run({ ...GOOD, ...change }, { conf: 40 });
    assert.ok(!rows.some((r) => r.status === "mismatch"), JSON.stringify(change));
  }
});
test("look-alike glyphs at middling confidence stay in manual review", () => {
  const { by } = run({ ...GOOD, passport: "L898902C3".replace("0", "O") }, { conf: 78 });
  assert.equal(by.passport_no.status, "review");
  assert.equal(by.passport_no.reason, "ocr");
});
test("a single digit off at middling confidence is review, at high confidence mismatch", () => {
  const mid = run({ ...GOOD, expiry: "15 APR 2013" }, { conf: 75 }).by.expiry;
  assert.equal(mid.status, "review");
  const high = run({ ...GOOD, expiry: "15 APR 2013" }, { conf: 96 }).by.expiry;
  assert.equal(high.status, "mismatch");
});
test("an uncertain MRZ downgrades differences to review", () => {
  const { by } = run({ ...GOOD, dob: "12 AUG 1979" }, { uncertainMRZ: true });
  assert.equal(by.dob.status, "review");
  assert.equal(by.dob.reason, "mrzUncertain");
});
test("digits misread as letters inside a printed date still match", () => {
  for (const dob of ["I2 AUG 1974", "12 AUG I974", "12 AUG 1974"]) {
    assert.ok(V.dateCandidates(dob).includes("1974-08-12"), dob);
  }
  assert.ok(V.dateCandidates("l2 AUG 1974").includes("1974-08-12"));
  assert.ok(V.dateCandidates("1S APR 2O12").includes("2012-04-15"));
});

// ---------- normalisation ----------
test("dates in many printed formats normalise to the same day", () => {
  const want = "1974-08-12";
  for (const s of ["12 AUG 1974", "12 Aug 74", "12/08/1974", "12-08-1974", "12.08.1974", "1974-08-12", "1974/08/12",
    "12 AUG / AOÛT 1974", "12 AUG/AUG 74", "AUG 12, 1974", "12 AOUT 1974", "١٢ AUG ١٩٧٤", "12 AUGUST 1974"]) {
    assert.ok(V.dateCandidates(s).includes(want), `${s} -> ${JSON.stringify(V.dateCandidates(s))}`);
  }
});
test("two-digit years offer both centuries", () => {
  const c = V.dateCandidates("12 AUG 49");
  assert.ok(c.includes("1949-08-12") && c.includes("2049-08-12"), JSON.stringify(c));
});
test("names: apostrophes, hyphens and umlauts follow ICAO transliteration", () => {
  assert.deepEqual(V.nameTokens("O'BRIEN"), ["OBRIEN"]);
  assert.deepEqual(V.nameTokens("EL-SAYED"), ["EL", "SAYED"]);
  const rows = (printedSurname, mrzSurname) => {
    const r = V.compare({ surname: { raw: printedSurname, confidence: 95, canonical: "X" }, given_names: { raw: "HANS", confidence: 95, canonical: "X" } },
      { surname: mrzSurname, given_names: "HANS", passport_no: "A1234567", nationality: "DEU", issuer: "D", dob: "1990-01-01", expiry: "2030-01-01" }, {});
    return r.find((x) => x.key === "full_name");
  };
  assert.equal(rows("MÜLLER", "MULLER").status, "match");
  assert.equal(rows("MÜLLER", "MUELLER").status, "match");
  assert.equal(rows("O'BRIEN", "OBRIEN").status, "match");
});
test("Germany prints D in the MRZ and DEUTSCH/GERMAN on the page", () => {
  const rows = V.compare({ nationality: { raw: "DEUTSCH", confidence: 95, canonical: "DEUTSCH" } },
    { nationality: "D", issuer: "D", surname: "X", given_names: "Y", dob: "1990-01-01", expiry: "2030-01-01", passport_no: "C01X00T47" }, {});
  assert.equal(rows.find((r) => r.key === "nationality").status, "match");
});
test("sex words in several languages map to M/F", () => {
  for (const [s, c] of [["F", "F"], ["FEMALE", "F"], ["FEMME", "F"], ["M", "M"], ["MASCULIN", "M"], ["ذكر", "M"], ["أنثى", "F"], ["M8.", "M"]]) {
    assert.equal(V.sexCode(s), c, s);
  }
});
test("nationality names and demonyms map to the MRZ code", () => {
  for (const [s, c] of [["EGYPTIAN", "EGY"], ["EGY", "EGY"], ["مصري", "EGY"], ["EGYPTIAN / مصري", "EGY"], ["SAUDI ARABIA", "SAU"], ["FRANCAISE", "FRA"]]) {
    assert.equal(V.nationalityCode(s), c, s);
  }
});
test("document type words map to P", () => {
  for (const s of ["P", "PASSPORT", "Passeport", "PA", "جواز سفر"]) assert.equal(V.docTypeCode(s), "P", s);
  assert.equal(V.docTypeCode("VISA"), null);
});

// ---------- labels from other languages ----------
test("French and Spanish labels are understood", () => {
  const rows = [
    line("Nom", 40, 40, 95), line("DUPONT", 40, 74, 93),
    line("Prénoms", 40, 130, 95), line("JEAN PIERRE", 40, 164, 93),
    line("Date de naissance", 40, 220, 95), line("12 AOUT 1974", 40, 254, 93)
  ];
  const r = V.extract(page(rows));
  assert.equal(r.surname.raw, "DUPONT");
  assert.equal(r.given_names.raw, "JEAN PIERRE");
  assert.equal(V.dateCandidates(r.dob.raw)[0], "1974-08-12");
});
test("a misread label letter still finds its field", () => {
  const rows = [line("Dote of birth", 40, 40, 90), line("12 AUG 1974", 40, 74, 93)];
  const r = V.extract(page(rows));
  assert.ok(r.dob && V.dateCandidates(r.dob.raw).includes("1974-08-12"));
});

// ---------- no cross-contamination ----------
test("a printed label is never taken as another field's value", () => {
  const rows = [line("Surname", 40, 40, 95), line("Given names", 40, 80, 95), line("ANNA MARIA", 40, 114, 93)];
  const r = V.extract(page(rows));
  assert.ok(!r.surname || !/GIVEN/i.test(r.surname.raw));
});
test("a field left blank on the page stays absent", () => {
  const { by } = run({ ...GOOD, pob: null, authority: null, issue: null });
  assert.equal(by.place_of_birth.detected, false);
  assert.equal(by.place_of_birth.status, "unread");
  assert.equal(by.issue_date.status, "unread");
  assert.ok(!by.authority);
});

console.log(failures ? `\n${failures} test(s) failed` : "\nAll VIZ tests passed");
process.exit(failures ? 1 : 0);
