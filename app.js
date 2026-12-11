"use strict";
/* RAMZ application layer.
   Detection/scoring stays in engine.js (unchanged); OCR stays in ocr.js.
   This file handles the bilingual UI, report rendering and PWA glue. */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

let lowConf = null;
let source = "text";
let lastReport = null;
let vizReadings = null;
let vizUncertain = false;
let imageJob = 0;
let pendingFile = null;
let readingImage = false;
let currentTab = "scan";
let samplesList = [];
let statusState = null;
let confState = null;
let editorMsgKey = null;
let unreadImage = null;
let statsData = null;

const ICON = { pass: "✓", fail: "✗", warn: "!", read_error: "?" };
const VIZ_KEYS = {
  passport_no: "fields.passport_no",
  surname: "fields.surname",
  given_names: "fields.given_names",
  full_name: "fields.full_name",
  dob: "fields.dob",
  expiry: "fields.expiry"
};

const savedLang = (() => { try { return localStorage.getItem("ramz-lang"); } catch (_) { return null; } })();
RAMZi18n.setLang(savedLang === "en" ? "en" : "ar");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const isRtl = () => RAMZi18n.getLang() === "ar";

// ---------- language ----------
function onLangChange() {
  buildSamples();
  updateCount();
  renderHint();
  renderStatus();
  renderEditorMsg();
  renderPreviewAlt();
  if (currentTab === "about") loadStats(true);
  if (lastReport && currentTab !== "about") {
    if (unreadImage) renderUnreadImage(unreadImage, false);
    else render(lastReport, false);
  }
  window.dispatchEvent(new CustomEvent("ramz-lang"));
}
$$("[data-lang]").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.lang === RAMZi18n.getLang()) return;
  RAMZi18n.setLang(b.dataset.lang);
  onLangChange();
}));
RAMZi18n.applyStatic();

// ---------- tabs ----------
function setTab(name) {
  currentTab = name;
  $$(".tab").forEach((x) => {
    const on = x.dataset.tab === name;
    x.classList.toggle("active", on);
    x.setAttribute("aria-selected", on ? "true" : "false");
  });
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
  const about = name === "about";
  $("#editor").classList.toggle("hidden", about);
  $("#result").classList.toggle("hidden", about || (!lastReport && !unreadImage));
  if (about) loadStats();
}
$$(".tab").forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));

// ---------- manual inputs ----------
function updateCount() {
  [["#l1", "#c1"], ["#l2", "#c2"]].forEach(([i, c]) => {
    const n = $(i).value.replace(/\s/g, "").length;
    $(c).textContent = n + "/44";
    $(c).className = "count " + (n === 44 ? "ok" : n ? "bad" : "");
  });
}
["#l1", "#l2"].forEach((id) => $(id).addEventListener("input", (e) => {
  const el = e.target;
  const caret = el.selectionStart ?? el.value.length;
  const upper = el.value.toUpperCase();
  const cleaned = upper.replace(/\s+/g, "");
  if (cleaned !== el.value) {
    const removed = upper.slice(0, caret).length - upper.slice(0, caret).replace(/\s+/g, "").length;
    el.value = cleaned;
    const next = Math.max(0, caret - removed);
    try { el.setSelectionRange(next, next); } catch (_) {}
  }
  imageJob++; pendingFile = null;
  vizReadings = null; source = "text"; lowConf = null;
  lastReport = null; unreadImage = null;
  confState = null; editorMsgKey = null;
  $("#result").classList.add("hidden");
  $("#result").replaceChildren();
  renderHint(); renderEditorMsg(); updateCount();
}));
updateCount();

// ---------- samples ----------
function buildSamples(force) {
  if (force || !samplesList.length) {
    try {
      samplesList = MRZEngine.samples();
    } catch (_) {
      $("#samples").textContent = RAMZi18n.t("manual.samplesError");
      return;
    }
  }
  const box = $("#samples");
  box.innerHTML = "";
  samplesList.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = RAMZi18n.sampleLabel(s.label);
    b.onclick = () => {
      $("#l1").value = s.line1; $("#l2").value = s.line2;
      imageJob++; pendingFile = null; vizReadings = null; source = "text"; lowConf = null;
      unreadImage = null; lastReport = null; confState = null; editorMsgKey = null;
      renderHint(); renderEditorMsg(); updateCount();
      runCheck();
    };
    box.appendChild(b);
  });
  const more = document.createElement("button");
  more.type = "button";
  more.className = "refresh";
  more.textContent = RAMZi18n.t("manual.refresh");
  more.onclick = () => buildSamples(true);
  box.appendChild(more);
}
buildSamples();

// ---------- status / hints ----------
function setRawStatus(text, err) {
  statusState = text ? { raw: text, err: !!err } : null;
  renderStatus();
}
function setStatus(key, err, params) {
  statusState = { key, err: !!err, params: params || null };
  renderStatus();
}
function renderStatus() {
  const s = $("#ocrstatus");
  if (!statusState) { s.classList.add("hidden"); s.textContent = ""; return; }
  s.classList.remove("hidden");
  s.classList.toggle("err", !!statusState.err);
  s.textContent = statusState.raw != null ? statusState.raw : RAMZi18n.t(statusState.key, statusState.params);
}
function setConfState(state) { confState = state; renderHint(); }
function renderHint() {
  const el = $("#confhint");
  if (!confState) { el.textContent = ""; return; }
  el.textContent = RAMZi18n.t(confState.key, confState.params);
}
function renderEditorMsg() {
  $("#editorMsg").textContent = editorMsgKey ? RAMZi18n.t(editorMsgKey) : "";
}
function renderPreviewAlt() {
  $("#preview").setAttribute("alt", RAMZi18n.t("scan.preview"));
}

// ---------- checking ----------
$("#go").addEventListener("click", runCheck);
async function runCheck() {
  // Spaces are not valid MRZ characters; people often paste them in groups of four.
  const line1 = $("#l1").value.replace(/\s+/g, ""), line2 = $("#l2").value.replace(/\s+/g, "");
  if (!line1.trim() && !line2.trim()) {
    editorMsgKey = "editor.needInput";
    renderEditorMsg();
    $("#l1").focus();
    return;
  }
  editorMsgKey = null; renderEditorMsg();
  const btn = $("#go");
  const oldLabel = btn.textContent;
  btn.disabled = true; btn.textContent = RAMZi18n.t("editor.checking");
  try {
    lastReport = MRZEngine.check(line1, line2, source, lowConf);
    if (source === "image" && vizReadings !== null) {
      lastReport.viz_comparison = KashefVIZ.compare(
        vizReadings, lastReport.fields,
        vizUncertain || !!lowConf?.length || !!lastReport.ocr_fixes.length ||
        lastReport.checks.some((c) => c.id.startsWith("CD_") && c.status !== "pass")
      );
    }
    if (source === "image") {
      $("#l1").value = lastReport.lines[0];
      $("#l2").value = lastReport.lines[1];
      updateCount();
    }
    // If core fields make no sense, this is a bad read, not a forged passport.
    const BASIC = ["FMT_DOCTYPE", "LG_ISSUER", "LG_NATIONALITY", "LG_DOB_VALID", "LG_EXP_VALID", "LG_SEX"];
    const broken = lastReport.checks.filter((c) => BASIC.includes(c.id) && c.status === "fail").length;
    if (source === "image" && broken >= 2) {
      unreadImage = { n: broken };
      renderUnreadImage(unreadImage, true);
      setStatus("status.unread", true);
      source = "text"; lowConf = [];
      return;
    }
    unreadImage = null;
    render(lastReport, true);
  } catch (e) {
    unreadImage = null;
    $("#result").classList.remove("hidden");
    $("#result").innerHTML = `<div class="status err">${esc(RAMZi18n.t("result.error", { msg: e.message }))}</div>`;
  } finally {
    btn.disabled = false; btn.textContent = oldLabel || RAMZi18n.t("editor.check");
  }
}

function renderUnreadImage(info, scroll) {
  $("#result").classList.remove("hidden");
  $("#result").innerHTML = `
    <div class="card card-pink">
      <h2>${esc(RAMZi18n.t("result.imageUnreadTitle"))}</h2>
      <p>${esc(RAMZi18n.t("result.imageUnreadBody", { n: info.n }))}</p>
      <p class="muted small">${esc(RAMZi18n.t("result.imageUnreadTip"))}</p>
    </div>`;
  if (scroll) $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- MRZ view ----------
function mrzHtml(lines, checks) {
  const mark = [Array(44).fill(""), Array(44).fill("")];
  const rank = { "": 0, warn: 1, read: 2, fail: 3 };
  checks.forEach((c) => {
    const cls = c.status === "fail" ? "fail" : c.status === "read_error" ? "read" : c.status === "warn" ? "warn" : "";
    if (!cls) return;
    const pos = c.id === "CD_COMPOSITE" ? [[2, 43, 44]] : c.positions;
    pos.forEach(([ln, a, b]) => {
      for (let i = a; i < b && i < 44; i++) if (rank[cls] > rank[mark[ln - 1][i]]) mark[ln - 1][i] = cls;
    });
  });
  return lines.map((l, k) => [...l].map((ch, i) => mark[k][i] ? `<span class="${mark[k][i]}">${esc(ch)}</span>` : esc(ch)).join("")).join("\n");
}

// ---------- field helpers ----------
function fieldRows(r) {
  const f = r.fields;
  const natCode = f.nationality || "";
  const natName = isRtl()
    ? (f.nationality_ar || "")
    : RAMZi18n.COUNTRY_EN[natCode] || "";
  const nationality = natCode + (natName && natName !== natCode ? " — " + natName : "");
  const sexCode = (r.lines[1] || "")[20] || "";
  return [
    ["fields.surname", f.surname || tNone()],
    ["fields.given_names", f.given_names || tNone()],
    ["fields.passport_no", f.passport_no || tNone()],
    ["fields.nationality", nationality || tNone()],
    ["fields.issuer", f.issuer || tNone()],
    ["fields.dob", f.dob || tNone()],
    ["fields.sex", RAMZi18n.sexName(sexCode)],
    ["fields.expiry", f.expiry || tNone()],
    ["fields.personal_no", f.personal_no || tNone()]
  ];
}
const tNone = () => RAMZi18n.t("fields.none");

function localizeSuggestion(s) {
  if (isRtl()) return s;
  let m = String(s).match(/^«(.)» في الخانة (\d+) يمكن تكون «(.)»$/);
  if (m) return `“${m[1]}” at position ${m[2]} could be “${m[3]}”`;
  m = String(s).match(/^رقم التحقق «(.)» يمكن يكون «(.)»$/);
  if (m) return `Check digit “${m[1]}” could be “${m[2]}”`;
  return s;
}

function vizLabel(key) { return RAMZi18n.t(VIZ_KEYS[key] || "report.viz.field"); }

function renderViz(rows) {
  if (!rows || !rows.length) return "";
  return `<div class="card">
    <h2>${esc(RAMZi18n.t("report.vizTitle"))}</h2>
    <p class="muted small">${esc(RAMZi18n.t("report.vizDesc"))}</p>
    <div class="table-wrap"><table class="viz-table">
      <thead><tr>
        <th>${esc(RAMZi18n.t("report.viz.field"))}</th>
        <th>${esc(RAMZi18n.t("report.viz.printed"))}</th>
        <th>${esc(RAMZi18n.t("report.viz.mrz"))}</th>
        <th>${esc(RAMZi18n.t("report.viz.comparison"))}</th>
      </tr></thead>
      <tbody>${rows.map((x) => `<tr>
        <th>${esc(vizLabel(x.key))}</th>
        <td dir="auto">${esc(x.viz || "—")}${x.derivedFromFullName ? ` <small class="muted">${esc(RAMZi18n.t("report.viz.fromFull"))}</small>` : ""}</td>
        <td dir="auto">${esc(x.mrz || "—")}</td>
        <td><span class="status-pill ${esc(x.status)}">${esc(RAMZi18n.t("report.viz." + x.status))}</span></td>
      </tr>`).join("")}</tbody>
    </table></div>
  </div>`;
}

// ---------- report ----------
function render(r, scroll) {
  unreadImage = null;
  const order = { fail: 0, read_error: 1, warn: 2, pass: 3 };
  const checks = [...r.checks].sort((a, b) => order[a.status] - order[b.status]);
  const rows = fieldRows(r);
  const fixes = r.ocr_fixes.length
    ? `<p class="fixes">${esc(RAMZi18n.t("report.fixes", { n: r.ocr_fixes.length }))} ${r.ocr_fixes.slice(0, 6).map((x) => `<span>${esc(x.from)}→${esc(x.to)}</span>`).join(isRtl() ? "، " : ", ")}</p>`
    : "";
  const summary = isRtl() ? r.summary : RAMZi18n.summary(r);

  $("#result").classList.remove("hidden");
  $("#result").innerHTML = `
  <div class="verdict lv-${esc(r.level)}" style="--score:${Number(r.risk_score) || 0}">
    <div class="gauge" aria-label="${esc(RAMZi18n.t("report.risk"))}: ${Number(r.risk_score)}">
      <div class="gauge-in"><b>${r.risk_score}</b><small>${esc(RAMZi18n.t("report.riskShort"))}</small></div>
    </div>
    <div class="verdict-body">
      <span class="verdict-badge">${esc(RAMZi18n.t("report.resultLabel"))}</span>
      <h2>${esc(RAMZi18n.levelName(r.level))}</h2>
      <p>${esc(summary)}</p>
      <small class="verdict-meta">${esc(RAMZi18n.t("report.risk"))} · ${esc(RAMZi18n.t("report.passed", { pass: r.counts.pass, total: r.counts.total }))}</small>
    </div>
  </div>
  <div class="card"><h2>${esc(RAMZi18n.t("report.mrzTitle"))}</h2>
    <div class="mrzview">${mrzHtml(r.lines, r.checks)}</div>
    <div class="legend">
      <span><i style="background:#e0728d"></i>${esc(RAMZi18n.t("report.legendFail"))}</span>
      <span><i style="background:#eab464"></i>${esc(RAMZi18n.t("report.legendRead"))}</span>
      <span><i style="background:#8fb8dd"></i>${esc(RAMZi18n.t("report.legendWarn"))}</span>
    </div>
    ${fixes}
  </div>
  <div class="card"><h2>${esc(RAMZi18n.t("report.fieldsTitle"))}</h2>
    <div class="table-wrap"><table>${rows.map(([k, v]) => `<tr><th>${esc(RAMZi18n.t(k))}</th><td class="v">${esc(v)}</td></tr>`).join("")}</table></div>
  </div>
  ${renderViz(r.viz_comparison)}
  <div class="card"><h2>${esc(RAMZi18n.t("report.checksTitle", { n: r.counts.total }))}</h2>
    <ul class="checks">
    ${checks.map((c) => `<li>
      <span class="ic ${esc(c.status)}">${ICON[c.status] || "?"}</span>
      <div class="check-body">${esc(RAMZi18n.checkMessage(c, r))}
        ${c.expected != null && c.status !== "pass" ? `<small>${esc(RAMZi18n.t("report.expected"))}: <b>${esc(c.expected)}</b> · ${esc(RAMZi18n.t("report.found"))}: <b>${esc(c.found)}</b></small>` : ""}
        ${(c.suggestions || []).length ? `<div class="sugg">${(isRtl() ? "💡 " : "Tip: ")}${c.suggestions.map((x) => esc(localizeSuggestion(x))).join(isRtl() ? " · " : " · ")}</div>` : ""}
        <small class="check-id" dir="ltr">${esc(c.id)}</small>
      </div>
    </li>`).join("")}
    </ul>
  </div>
  <div class="actions">
    <button class="btn btn-primary" id="print-report">${esc(RAMZi18n.t("report.exportPdf"))}</button>
    <button class="btn btn-soft" id="dl">${esc(RAMZi18n.t("report.downloadJson"))}</button>
  </div>
  <p class="disc">${esc(RAMZi18n.t("report.disclaimer"))}</p>`;

  $("#print-report").onclick = () => window.print();
  $("#dl").onclick = () => {
    const out = JSON.parse(JSON.stringify(r));
    out.report_language = RAMZi18n.getLang();
    out.level_display = RAMZi18n.levelName(r.level);
    out.summary_display = summary;
    out.disclaimer_display = RAMZi18n.t("report.disclaimer");
    out.fields_display = Object.fromEntries(rows.map(([k, v]) => [RAMZi18n.t(k), v]));
    out.checks = out.checks.map((c) => ({ ...c, message_display: RAMZi18n.checkMessage(c, r) }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    a.download = "ramz-report.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (scroll) $("#result").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- image / OCR ----------
function loadImage(file) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error(RAMZi18n.t("status.imageError")));
    img.src = URL.createObjectURL(file);
  });
}
// Pre-warm the MRZ model when the scan tab is used.
document.querySelector('[data-tab="scan"]').addEventListener("click", () => {
  MRZOCR.getWorker("mrz").catch(() => {});
}, { once: true });

async function handleFile(file) {
  if (!file || !/^image\//.test(file.type)) return;
  const job = ++imageJob;
  vizReadings = null; vizUncertain = false; lastReport = null; unreadImage = null;
  $("#result").classList.add("hidden");
  $("#result").replaceChildren();
  if (readingImage) { pendingFile = file; return; }
  readingImage = true;
  try {
    const img = await loadImage(file);
    if (job !== imageJob) { URL.revokeObjectURL(img.src); return; }
    const old = $("#preview").getAttribute("src");
    if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
    $("#preview").src = img.src;
    $("#imgbox").classList.remove("hidden");
    setStatus("status.preparing");
    const r = await MRZOCR.read(img, {
      uiLang: RAMZi18n.getLang(),
      onStatus: (msg) => setRawStatus(msg)
    });
    if (job !== imageJob) return;
    if (!r) {
      setStatus("status.noMrz", true);
      return;
    }
    setStatus("status.viz");
    const readings = await MRZOCR.readVIZ(img, r.vizBand, $("#viz-language").value).catch(() => ({}));
    if (job !== imageJob) return;
    vizReadings = readings;
    vizUncertain = r.unclear || r.fallback;
    $("#l1").value = r.line1;
    $("#l2").value = r.line2;
    lowConf = r.lowConf; source = "image"; updateCount();
    if (r.unclear) setConfState({ key: "conf.unclear" });
    else if (r.fallback) setConfState({ key: "conf.fallback" });
    else if (lowConf.length) setConfState({ key: "conf.low", params: { n: lowConf.length } });
    else setConfState(null);
    setStatus("status.done");
    runCheck();
  } catch (err) {
    if (job === imageJob) {
      if (err?.code === "engine") setStatus("status.engineError", true);
      else setRawStatus(err.message || RAMZi18n.t("status.ocrError"), true);
    }
  } finally {
    readingImage = false;
    const next = pendingFile; pendingFile = null;
    if (next) handleFile(next);
  }
}
for (const id of ["#file", "#cam"]) $(id).addEventListener("change", (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  handleFile(f);
});
const dz = $("#drop");
["dragenter", "dragover"].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove("over"); }));
dz.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));

// ---------- accuracy page ----------
async function loadStats(force) {
  const box = $("#stats");
  if (statsData && !force) { renderStats(); return; }
  if (!statsData) box.textContent = RAMZi18n.t("stats.loading");
  try {
    const s = await (await fetch("eval_results.json")).json();
    if (!s.by_type) { box.textContent = RAMZi18n.t("stats.run"); return; }
    statsData = s;
    renderStats();
  } catch (_) {
    box.textContent = RAMZi18n.t("stats.error");
  }
}
function renderStats() {
  const s = statsData;
  if (!s) return;
  const locale = isRtl() ? "ar-EG" : "en-US";
  $("#stats").innerHTML = `
    <p>${esc(RAMZi18n.t("stats.clean", { n: s.clean_samples.toLocaleString(locale), rate: s.false_positive_rate }))}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>${esc(RAMZi18n.t("stats.tamperHeader", { n: s.tamper_samples_per_type.toLocaleString(locale) }))}</th><th>${esc(RAMZi18n.t("stats.detected"))}</th></tr></thead>
      <tbody>${s.by_type.map((x) => `<tr>
        <td>${esc(RAMZi18n.t("stats.type." + x.type) === "stats.type." + x.type ? x.label : RAMZi18n.t("stats.type." + x.type))}<div class="bar"><i style="width:${Number(x.flagged) || 0}%"></i></div></td>
        <td><b>${x.flagged}%</b></td>
      </tr>`).join("")}</tbody>
    </table></div>`;
}
