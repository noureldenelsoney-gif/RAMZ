"use strict";
const assert = require("assert");
const E = require("../engine.js");
const today = new Date(Date.UTC(2026, 11, 11));

let failures = 0;
function test(name, fn) {
  try { fn(); console.log("PASS", name); }
  catch (e) { failures++; console.log("FAIL", name, "-", e.message); }
}

test("official ICAO specimen is clean", () => {
  const r = E.check("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", "L898902C36UTO7408122F1204159ZE184226B<<<<<10", "text", null, today);
  assert.equal(r.level, "clean", JSON.stringify(r.checks.filter(c => c.status !== "pass")));
  assert.ok(r.risk_score <= 5, "expired specimen may carry a low warning, got " + r.risk_score);
  assert.equal(r.fields.surname, "ERIKSSON");
  assert.equal(r.fields.given_names, "ANNA MARIA");
  assert.equal(r.fields.passport_no, "L898902C3");
  assert.equal(r.fields.dob, "1974-08-12");
  assert.equal(r.fields.expiry, "2012-04-15");
});

test("1000 generated valid passports are all clean", () => {
  for (let i = 0; i < 1000; i++) {
    const [a, b] = E.randomMrz();
    const r = E.check(a, b, "text", null, today);
    assert.equal(r.level, "clean", `sample ${i}: ${a} / ${b} -> ${r.risk_score}`);
    assert.equal(r.counts.fail, 0, `sample ${i}: ${JSON.stringify(r.checks.filter(c => c.status !== "pass"))}`);
  }
});

test("each generated tamper class is detected", () => {
  const kinds = ["dob_digit", "expiry_digit", "passport_digit"];
  for (let i = 0; i < 300; i++) {
    for (const kind of kinds) {
      const label = kind === "dob_digit" ? "تاريخ الميلاد" : kind === "expiry_digit" ? "الانتهاء" : "رقم الجواز";
      const s = E.samples().find(x => x.label.includes("متلاعب") && x.label.includes(label));
      const r = E.check(s.line1, s.line2, "text", null, today);
      assert.notEqual(r.level, "clean", `${kind} not detected: ${s.line1} / ${s.line2}`);
    }
  }
});

test("wrong check digit fails at both component and composite", () => {
  const base = E.samples()[1];
  const a = base.line1, b = base.line2;
  const idx = 9;
  const changed = b.slice(0, idx) + (b[idx] === "0" ? "1" : "0") + b.slice(idx + 1);
  const r = E.check(a, changed, "text", null, today);
  assert.equal(r.checks.find(c => c.id === "CD_PASSPORT").status, "fail");
  assert.equal(r.checks.find(c => c.id === "CD_COMPOSITE").status, "fail");
  assert.ok(r.risk_score >= 90);
});

test("a failed check at a low-confidence character is a read error", () => {
  const base = E.samples()[1];
  const a = base.line1, b = base.line2;
  const bad = b.slice(0, 14) + (b[14] === "0" ? "1" : "0") + b.slice(15);
  // lowConf format: [line, 0-based pos] marks a character the OCR was unsure of
  const r = E.check(a, bad, "image", [[2, 14]], today);
  const dob = r.checks.find(c => c.id === "CD_DOB");
  assert.equal(dob.status, "read_error", "expected read_error, got " + dob.status);
  // The same change from manual input stays a hard failure.
  const manual = E.check(a, bad, "text", null, today);
  assert.equal(manual.checks.find(c => c.id === "CD_DOB").status, "fail");
});

test("a disputed OCR character is repaired only when the observed alternative allows it", () => {
  const a = "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<";
  const b = "L898902C36UTO7408122F1204159ZE184226B<<<<<10";
  const bad = b.slice(0, 7) + "6" + b.slice(8); // C -> 6 creates a failing passport check
  const allowed = E.check(a, bad, "image", [[2, 5, "08"]], today);
  assert.equal(allowed.checks.find(c => c.id === "CD_PASSPORT").status, "read_error");
  const blocked = E.check(a, bad, "image", [[2, 5, "0"]], today);
  assert.equal(blocked.checks.find(c => c.id === "CD_PASSPORT").status, "fail");
});

test("professional recompute is not falsely claimed detectable from MRZ alone", () => {
  let seen = 0;
  for (const s of E.samples()) {
    if (!s.label.includes("محترف")) continue;
    seen++;
    const r = E.check(s.line1, s.line2, "text", null, today);
    assert.equal(r.level, "clean", "recompute sample should not be flagged from MRZ alone");
  }
  assert.equal(seen, 1);
});

test("country-specific Egypt passport format is enforced", () => {
  const r = E.check("P<EGYHASSAN<<AHMED<<<<<<<<<<<<<<<<<<<<<<<<<<", "A123456784EGY9001014M3001018<<<<<<<<<<<<<<02", "text", null, today);
  assert.equal(r.checks.find(c => c.id === "CT_PASSPORT_FMT").status, "pass");
  const bad = E.check("P<EGYHASSAN<<AHMED<<<<<<<<<<<<<<<<<<<<<<<<<<", "1123456784EGY9001014M3001018<<<<<<<<<<<<<<02", "text", null, today);
  assert.equal(bad.checks.find(c => c.id === "CT_PASSPORT_FMT").status, "fail");
});

console.log(failures ? `\n${failures} test(s) failed` : "\nAll engine tests passed");
process.exit(failures ? 1 : 0);
