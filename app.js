"use strict";
/* RAMZ application layer.
   engine.js stays the canonical MRZ/ICAO engine. viz.js compares printed
   fields, visual.js measures image signals, risk.js combines the layers.
   Everything here is UI orchestration, bilingual rendering and local history. */

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const t = (k, p) => RAMZi18n.t(k, p);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const isRtl = () => RAMZi18n.getLang() === "ar";
const icon = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const clone = (v) => JSON.parse(JSON.stringify(v));
const NA = "—";

const VIEWS = ["dashboard", "scan", "manual", "visual", "report", "history", "method", "settings"];
const HISTORY_KEY = "ramz-history";
const PREFS_KEY = "ramz-settings";
const HISTORY_LIMIT = 50;
const SIDEBAR_KEY = "ramz-sidebar";

const state = {
  view: "dashboard",
  source: "text",
  report: null,
  viz: null,
  visual: null,
  risk: null,
  readings: null,
  visualLayout: null,
  imageURL: null,
  imageInfo: null,
  fileName: "",
  lowConf: null,
  vizUncertain: false,
  unread: null,
  createdAt: null,
  savedId: null,
  fromHistory: false,
  busy: false,
  pendingFile: null,
  imageJob: 0,
  ocrUnclear: false,
  ocrFallback: false
};

let statusState = null;
let confState = null;
let editorMsgKey = null;
let samplesList = [];
let statsData = null;
let busyTimer = null;

const savedLang = (() => {
  try { return localStorage.getItem("ramz-lang"); } catch (_) { return null; }
})();
RAMZi18n.setLang(savedLang === "en" ? "en" : "ar");

const prefs = (() => {
  const base = { vizLang: "eng" };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (raw && typeof raw === "object") Object.assign(base, raw);
  } catch (_) {}
  if (!["eng", "ara", "fra", "spa", "deu"].includes(base.vizLang)) base.vizLang = "eng";
  return base;
})();

function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {}
}

// ------------------------------------------------------------------ language
function onLangChange() {
  RAMZi18n.applyStatic();
  buildSamples();
  updateCount();
  renderHint();
  renderEditorMsg();
  renderStatus();
  renderImageInfo();
  refreshVizSelects();
  renderCurrentView();
  syncSidebarLabels();
  window.dispatchEvent(new CustomEvent("ramz-lang"));
}
$$("[data-lang]").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.lang === RAMZi18n.getLang()) return;
  RAMZi18n.setLang(b.dataset.lang);
  onLangChange();
}));
RAMZi18n.applyStatic();

function refreshVizSelects() {
  for (const id of ["#viz-language", "#viz-language-settings"]) {
    const el = $(id);
    if (el) el.value = prefs.vizLang;
  }
}
for (const id of ["#viz-language", "#viz-language-settings"]) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener("change", () => {
    prefs.vizLang = el.value;
    savePrefs();
    refreshVizSelects();
  });
}
refreshVizSelects();

// ------------------------------------------------------------------ navigation
let hashLock = false;
function setView(name, opts) {
  if (!VIEWS.includes(name)) name = "dashboard";
  state.view = name;
  for (const v of $$(".view")) v.classList.toggle("active", v.dataset.view === name);
  for (const n of $$(".nav-item")) {
    const on = n.dataset.view === name;
    n.classList.toggle("active", on);
    n.setAttribute("aria-current", on ? "page" : "false");
  }
  closeSidebar();
  moveNavIndicator();
  const o = opts || {};
  if (o.hash !== false) {
    hashLock = true;
    try { history.replaceState(null, "", "#" + name); } catch (_) { location.hash = name; }
    setTimeout(() => { hashLock = false; }, 0);
  }
  renderCurrentView();
  if (o.scroll !== false) window.scrollTo({ top: 0, behavior: "smooth" });
  if (o.focus) $("#main")?.focus({ preventScroll: true });
}
function renderCurrentView() {
  if (state.view === "dashboard") renderDashboard();
  else if (state.view === "visual") renderVisual();
  else if (state.view === "report") renderReport();
  else if (state.view === "history") renderHistory();
  else if (state.view === "method") loadStats();
  else if (state.view === "settings") renderSettings();
}

document.addEventListener("click", (e) => {
  const nav = e.target.closest(".nav-item[data-view]");
  if (nav) { setView(nav.dataset.view); return; }
  const go = e.target.closest("[data-go]");
  if (go) { e.preventDefault(); setView(go.dataset.go); return; }
  const act = e.target.closest("[data-action]");
  if (act) Promise.resolve(handleAction(act)).catch(() => toast("toast.failed", true));
});

function handleAction(el) {
  const action = el.dataset.action;
  const id = el.dataset.id;
  if (action === "save-history") return saveToHistory();
  if (action === "download-json") return downloadJSON();
  if (action === "download-html") return downloadHTML();
  if (action === "print") { window.print(); return; }
  if (action === "new-scan") { resetReport(); setView("scan"); return; }
  if (action === "open-visual") { setView("visual"); return; }
  if (action === "open-history") return openSaved(id);
  if (action === "delete-history") return deleteSaved(id);
  if (action === "download-history") return downloadSaved(id);
  if (action === "clear-history") return clearHistory(true);
  if (action === "delete-current") return deleteSaved(id || state.savedId);
  if (action === "go-scan") { setView("scan"); return; }
  if (action === "go-manual") { setView("manual"); return; }
  if (action === "go-report") { setView("report"); return; }
}

// ------------------------------------------------------------------ sidebar
// Desktop: collapsible rail whose state is remembered. Phones/tablets: the same
// element is an off-canvas drawer opened from the header button.
const sideMQ = window.matchMedia("(max-width: 1024px)");
let sidebarCollapsed = document.documentElement.classList.contains("side-collapsed");

function applySidebarState(collapsed, persist = true) {
  sidebarCollapsed = !!collapsed;
  document.documentElement.classList.toggle("side-collapsed", sidebarCollapsed);
  if (persist) {
    try { localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? "collapsed" : "expanded"); } catch (_) {}
  }
  syncSidebarLabels();
}
function syncSidebarLabels() {
  const btn = $("#side-toggle");
  const bar = $("#sidebar");
  if (!btn || !bar) return;
  const mobile = sideMQ.matches;
  const open = bar.classList.contains("open");
  const label = mobile ? t("nav.close") : t(sidebarCollapsed ? "nav.expand" : "nav.collapse");
  btn.setAttribute("aria-label", label);
  btn.title = label;
  btn.setAttribute("aria-expanded", String(mobile ? open : !sidebarCollapsed));
  for (const n of $$(".nav-item")) {
    const text = (n.querySelector("span")?.textContent || "").trim();
    // Labels are hidden in the collapsed rail, so show them as tooltips.
    if (!mobile && sidebarCollapsed && text) n.title = text;
    else n.removeAttribute("title");
  }
}
// The selection pill sits at row index * row height; no measuring needed.
function moveNavIndicator() {
  const nav = $(".side-nav");
  if (!nav) return;
  const i = $$(".nav-item").findIndex((n) => n.classList.contains("active"));
  if (i < 0) return;
  nav.style.setProperty("--nav-i", String(i));
  nav.classList.add("has-active");
}
function openSidebar() {
  const bar = $("#sidebar");
  if (!bar) return;
  bar.classList.add("open");
  if ($("#scrim")) $("#scrim").hidden = false;
  $("#menu-toggle")?.setAttribute("aria-expanded", "true");
  document.body.classList.add("nav-open");
  syncSidebarLabels();
  setTimeout(() => ($(".nav-item.active") || $(".nav-item"))?.focus({ preventScroll: true }), 40);
}
function closeSidebar(returnFocus) {
  const bar = $("#sidebar");
  const wasOpen = !!bar?.classList.contains("open");
  bar?.classList.remove("open");
  if ($("#scrim")) $("#scrim").hidden = true;
  $("#menu-toggle")?.setAttribute("aria-expanded", "false");
  document.body.classList.remove("nav-open");
  syncSidebarLabels();
  if (returnFocus === true && wasOpen) $("#menu-toggle")?.focus({ preventScroll: true });
}
$("#menu-toggle")?.addEventListener("click", () => {
  if ($("#sidebar").classList.contains("open")) closeSidebar(true); else openSidebar();
});
$("#side-toggle")?.addEventListener("click", () => {
  if (sideMQ.matches) closeSidebar(true);
  else applySidebarState(!sidebarCollapsed);
});
$("#scrim")?.addEventListener("click", () => closeSidebar(true));
document.addEventListener("keydown", (e) => {
  const bar = $("#sidebar");
  if (!bar?.classList.contains("open")) return;
  if (e.key === "Escape") { closeSidebar(true); return; }
  if (e.key !== "Tab") return;
  // keep keyboard focus inside the open drawer
  const items = $$("button", bar).filter((b) => b.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
const onSideMQ = () => { if (!sideMQ.matches) closeSidebar(); syncSidebarLabels(); };
if (sideMQ.addEventListener) sideMQ.addEventListener("change", onSideMQ); else sideMQ.addListener(onSideMQ);

window.addEventListener("hashchange", () => {
  if (hashLock) return;
  const name = location.hash.slice(1);
  if (VIEWS.includes(name) && name !== state.view) setView(name, { hash: false });
});

// ------------------------------------------------------------------ toasts / dialogs
function toast(key, error) {
  const root = $("#toast-root");
  if (!root) return;
  const node = document.createElement("div");
  node.className = "toast" + (error ? " error" : "");
  node.setAttribute("role", "status");
  node.textContent = t(key);
  root.appendChild(node);
  setTimeout(() => node.remove(), 3600);
}

function confirmDialog({ title, body, danger }) {
  return new Promise((resolve) => {
    const root = $("#modal-root");
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">${esc(title)}</h2>
        <p>${esc(body)}</p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal="cancel">${esc(t("common.cancel"))}</button>
          <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-modal="ok">${esc(danger ? t("common.delete") : t("common.confirm"))}</button>
        </div>
      </div>`;
    root.appendChild(wrap);
    const done = (value) => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(value); };
    const onKey = (e) => {
      if (e.key === "Escape") done(false);
      if (e.key === "Enter") done(true);
    };
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) return done(false);
      const b = e.target.closest("[data-modal]");
      if (!b) return;
      done(b.dataset.modal === "ok");
    });
    document.addEventListener("keydown", onKey);
    setTimeout(() => wrap.querySelector('[data-modal="ok"]')?.focus(), 20);
  });
}

// ------------------------------------------------------------------ status / hints
function setStatus(next, err) {
  if (!next) statusState = null;
  else if (typeof next === "string") statusState = { raw: next, err: !!err };
  else statusState = { key: next.key, params: next.params || null, err: !!err };
  renderStatus();
}
function renderStatus() {
  const el = $("#ocrstatus");
  if (!el) return;
  if (!statusState) { el.classList.add("hidden"); el.textContent = ""; return; }
  el.classList.remove("hidden");
  el.classList.toggle("err", !!statusState.err);
  el.textContent = statusState.raw != null ? statusState.raw : t(statusState.key, statusState.params);
}
function setConfState(next) { confState = next; renderHint(); }
function renderHint() {
  const el = $("#confhint");
  if (!el) return;
  el.textContent = confState ? t(confState.key, confState.params) : "";
}
function renderEditorMsg() {
  const el = $("#editorMsg");
  if (el) el.textContent = editorMsgKey ? t(editorMsgKey) : "";
}
function renderImageInfo() {
  const el = $("#image-info");
  if (!el) return;
  el.textContent = state.imageInfo
    ? t("scan.info", { w: state.imageInfo.w, h: state.imageInfo.h })
    : "";
}
function showProgress(on) {
  const p = $("#scan-progress");
  if (!p) return;
  p.classList.toggle("hidden", !on);
  clearTimeout(busyTimer);
  if (on) {
    busyTimer = setTimeout(() => { if (!state.busy) p.classList.add("hidden"); }, 300000);
  }
}

// ------------------------------------------------------------------ manual inputs
function updateCount() {
  [["#l1", "#c1"], ["#l2", "#c2"]].forEach(([i, c]) => {
    const input = $(i), label = $(c);
    if (!input || !label) return;
    const n = input.value.replace(/\s/g, "").length;
    label.textContent = n + "/44";
    label.className = "count " + (n === 44 ? "ok" : n ? "bad" : "");
  });
}
function resetReport() {
  state.report = null; state.viz = null; state.visual = null; state.risk = null;
  state.readings = null; state.visualLayout = null; state.unread = null;
  state.lowConf = null; state.vizUncertain = false; state.createdAt = null;
  state.savedId = null; state.fromHistory = false;
  if (state.source !== "image") { state.visual = null; }
  confState = null; editorMsgKey = null;
  renderHint(); renderEditorMsg();
  renderCurrentView();
}
["#l1", "#l2"].forEach((id) => $(id)?.addEventListener("input", (e) => {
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
  state.imageJob++;
  state.pendingFile = null;
  state.source = "text";
  state.report = null; state.viz = null; state.visual = null; state.risk = null;
  state.readings = null; state.unread = null; state.lowConf = null;
  state.createdAt = null; state.savedId = null; state.fromHistory = false;
  confState = null; editorMsgKey = null;
  renderHint(); renderEditorMsg(); updateCount();
  if (state.view === "report" || state.view === "visual") renderCurrentView();
}));
updateCount();

$("#clear-lines")?.addEventListener("click", () => {
  $("#l1").value = ""; $("#l2").value = "";
  state.imageJob++; state.source = "text"; resetReport();
  updateCount();
  $("#l1").focus();
});

$("#go")?.addEventListener("click", () => runCheck(true));
$("#new-samples")?.addEventListener("click", () => buildSamples(true));

// ------------------------------------------------------------------ samples
function buildSamples(force) {
  if (force || !samplesList.length) {
    try { samplesList = MRZEngine.samples(); }
    catch (_) { $("#samples").textContent = t("manual.samplesError"); return; }
  }
  const box = $("#samples");
  if (!box) return;
  box.innerHTML = "";
  samplesList.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = RAMZi18n.sampleLabel(s.label);
    b.addEventListener("click", () => {
      $("#l1").value = s.line1;
      $("#l2").value = s.line2;
      state.imageJob++; state.pendingFile = null;
      state.source = "text"; state.readings = null; state.viz = null;
      state.visual = null; state.risk = null; state.unread = null;
      state.lowConf = null; state.createdAt = null; state.savedId = null;
      state.fromHistory = false; confState = null; editorMsgKey = null;
      renderHint(); renderEditorMsg(); updateCount();
      runCheck(true);
    });
    box.appendChild(b);
  });
  if (!samplesList.length) box.textContent = t("manual.samplesError");
}
buildSamples();

// ------------------------------------------------------------------ MRZ view
function mrzHtml(lines, checks) {
  const mark = [Array(44).fill(""), Array(44).fill("")];
  const rank = { "": 0, warn: 1, read: 2, fail: 3 };
  (checks || []).forEach((c) => {
    const cls = c.status === "fail" ? "fail" : c.status === "read_error" ? "read" : c.status === "warn" ? "warn" : "";
    if (!cls) return;
    const pos = c.id === "CD_COMPOSITE" ? [[2, 43, 44]] : c.positions;
    (pos || []).forEach(([ln, a, b]) => {
      for (let i = a; i < b && i < 44; i++) {
        if (!mark[ln - 1]) continue;
        if (rank[cls] > rank[mark[ln - 1][i]]) mark[ln - 1][i] = cls;
      }
    });
  });
  return (lines || []).map((l, k) => [...l].map((ch, i) => {
    const cls = mark[k]?.[i];
    return cls ? `<span class="${cls}">${esc(ch)}</span>` : esc(ch);
  }).join("")).join("\n");
}

// ------------------------------------------------------------------ dashboard
function historyList() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((x) => x && x.report) : [];
  } catch (_) { return []; }
}
function writeHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_LIMIT))); }
  catch (_) { toast("toast.failed", true); }
}

function levelOfCurrent() {
  return state.risk?.level || state.report?.level || "clean";
}
function scoreOfCurrent() {
  return state.risk?.score ?? state.report?.risk_score ?? 0;
}

// The engine summary only describes MRZ checks. When printed-data or visual
// findings are present the headline must reflect the combined verdict too,
// otherwise a 28-point result could read "all checks passed".
// The surname / given-name rows only break the full name into parts; the full
// name row already carries their verdict, so they are not counted twice.
const vizScored = (rows) => (rows || []).filter((r) => !r.detail);

function combinedSummary(report, vizRows, visual) {
  if (!report) return "";
  const base = isRtl() ? report.summary : RAMZi18n.summary(report);
  const viz = vizScored(vizRows);
  const mismatches = viz.filter((r) => r.status === "mismatch").length;
  const reviews = viz.filter((r) => r.status === "review" && !["low", "ocr", "near", "script", "mrzUncertain"].includes(r.reason)).length;
  const visualN = (visual?.signals || []).filter((s) => s.type === "manipulation").length;
  if (!mismatches && !reviews && !visualN) return base;
  const parts = [];
  const fails = report.counts?.fail || 0;
  const reads = report.counts?.read_error || 0;
  if (fails) parts.push(t("summary.failed", { n: fails }));
  if (reads) parts.push(t("summary.reads", { n: reads }));
  if (mismatches) parts.push(t("summary.vizMismatch", { n: mismatches }));
  if (reviews) parts.push(t("summary.vizReview", { n: reviews }));
  if (visualN) parts.push(t("summary.visual", { n: visualN }));
  return parts.join(t("summary.join")) + ".";
}

function renderDashboard() {
  const hero = $("#dash-verdict");
  if (hero) {
    if (state.report && !state.unread) {
      const score = scoreOfCurrent();
      const level = levelOfCurrent();
      const vizMis = vizScored(state.viz).filter((r) => r.status === "mismatch").length;
      const visualN = (state.visual?.signals || []).filter((s) => s.type === "manipulation").length;
      hero.innerHTML = `
        <div class="verdict-hero lv-${esc(level)}">
          <div class="gauge ${esc(level)}">
            <svg viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="45"/><circle class="ring-fg" cx="50" cy="50" r="45" stroke-dasharray="${Math.max(0, Math.min(100, score)) * 2.827} 282.7"/></svg>
            <div class="gauge-in"><b>${score}</b><small>${esc(t("report.riskShort"))}</small></div>
          </div>
          <div class="verdict-copy">
            <span class="badge lv-${esc(level)}">${esc(t("dash.lastResult"))}</span>
            <h3>${esc(RAMZi18n.levelName(level))}</h3>
            <p>${esc(combinedSummary(state.report, state.viz, state.visual))}</p>
            <div class="row-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-action="go-report">${icon("report")}<span>${esc(t("nav.report"))}</span></button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="go-scan">${icon("scan")}<span>${esc(t("report.newScan"))}</span></button>
            </div>
          </div>
        </div>`;
      const set = (id, value, cls) => {
        const el = $(id);
        if (!el) return;
        el.textContent = value;
        el.className = cls || "";
      };
      set("#dash-score", String(score));
      set("#dash-checks", `${state.report.counts.pass}/${state.report.counts.total}`);
      set("#dash-checks-note", t("report.passed", { pass: state.report.counts.pass, total: state.report.counts.total }));
      set("#dash-viz", state.viz ? String(vizMis) : NA);
      set("#dash-viz-note", state.viz ? t("dash.vizMismatch") : t("report.source.text"));
      set("#dash-visual", state.visual ? String(visualN) : NA);
      set("#dash-visual-note", state.visual ? t("visual.signalsCount", { n: (state.visual.signals || []).filter((s) => s.type === "manipulation").length }) : t("common.none"));
    } else {
      hero.innerHTML = `
        <div class="empty-state">
          <span class="pill-icon">${icon("dash")}</span>
          <h2>${esc(t("dash.noReport"))}</h2>
          <p>${esc(t("dash.noReportBody"))}</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" data-go="scan">${icon("camera")}<span>${esc(t("scan.camera"))}</span></button>
            <button type="button" class="btn btn-ghost" data-go="manual">${icon("keyboard")}<span>${esc(t("nav.manual"))}</span></button>
          </div>
        </div>`;
      for (const [id, v] of [["#dash-score", NA], ["#dash-checks", NA], ["#dash-viz", NA], ["#dash-visual", NA]]) {
        const el = $(id); if (el) el.textContent = v;
      }
      for (const id of ["#dash-checks-note", "#dash-viz-note", "#dash-visual-note"]) {
        const el = $(id); if (el) el.textContent = "";
      }
    }
  }
  const recent = $("#dash-recent");
  if (recent) {
    const list = historyList().slice(0, 4);
    if (!list.length) {
      recent.innerHTML = `<p class="empty-inline">${esc(t("history.emptyBody"))}</p>`;
    } else {
      recent.innerHTML = list.map((h) => {
        const name = h.report?.fields?.surname
          ? [h.report.fields.given_names, h.report.fields.surname].filter(Boolean).join(" ")
          : t("history.noName");
        const lvl = h.risk?.level || h.report.level;
        return `<button type="button" class="recent-item" data-action="open-history" data-id="${esc(h.id)}">
          <span><strong>${esc(name)}</strong><small dir="ltr">${esc(h.report.fields?.passport_no || NA)} · ${esc(fmtTime(h.createdAt))}</small></span>
          <span class="recent-score" style="color:${scoreColor(lvl)}">${Number(h.risk?.score ?? h.report.risk_score ?? 0)}</span>
        </button>`;
      }).join("");
    }
  }
}
function scoreColor(level) {
  return level === "clean" ? "var(--green)" : level === "notice" ? "var(--amber)" : level === "suspicious" || level === "high" ? "var(--red)" : "var(--sage)";
}
function fmtTime(iso) {
  if (!iso) return NA;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return NA;
  return d.toLocaleString(isRtl() ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
}

// ------------------------------------------------------------------ history storage
function snapshotCurrent() {
  if (!state.report || state.unread) return null;
  return {
    id: state.savedId || `r-${Date.now().toString(36)}`,
    createdAt: state.createdAt || new Date().toISOString(),
    source: state.source,
    report: clone(state.report),
    viz: state.viz ? clone(state.viz) : null,
    risk: state.risk ? clone(state.risk) : null,
    visual: state.visual ? { score: state.visual.score, signals: clone(state.visual.signals), metrics: clone(state.visual.metrics) } : null
  };
}
async function saveToHistory() {
  const snap = snapshotCurrent();
  if (!snap) { toast("toast.noReport"); return; }
  if (state.savedId) { toast("toast.saved"); return; }
  const ok = await confirmDialog({ title: t("history.saveTitle"), body: t("history.saveBody") });
  if (!ok) return;
  const list = historyList();
  list.unshift(snap);
  writeHistory(list);
  state.savedId = snap.id;
  state.createdAt = snap.createdAt;
  toast("toast.saved");
  renderCurrentView();
}
function findSaved(id) { return historyList().find((h) => h.id === id) || null; }
function openSaved(id) {
  const h = findSaved(id);
  if (!h) { toast("toast.failed", true); return; }
  state.report = h.report;
  state.viz = h.viz || null;
  state.risk = h.risk || null;
  state.visual = h.visual ? { ...h.visual, regions: [], analyzed: true } : null;
  state.source = h.source || "text";
  state.unread = null;
  state.lowConf = null;
  state.vizUncertain = false;
  state.readings = null;
  state.visualLayout = null;
  state.createdAt = h.createdAt;
  state.savedId = h.id;
  state.fromHistory = true;
  state.imageURL = null;
  state.imageInfo = null;
  if (h.report?.lines) {
    $("#l1").value = h.report.lines[0] || "";
    $("#l2").value = h.report.lines[1] || "";
    updateCount();
  }
  setView("report", { hash: false });
}
async function deleteSaved(id) {
  if (!id) { toast("toast.noReport"); return; }
  const ok = await confirmDialog({ title: t("history.deleteTitle"), body: t("history.deleteBody"), danger: true });
  if (!ok) return;
  writeHistory(historyList().filter((h) => h.id !== id));
  if (state.savedId === id) state.savedId = null;
  toast("toast.deleted");
  renderCurrentView();
}
async function clearHistory(fromSettings) {
  if (!historyList().length) { toast("toast.noReport"); return; }
  const ok = await confirmDialog({
    title: t(fromSettings ? "settings.clearHistoryTitle" : "history.clearTitle"),
    body: t(fromSettings ? "settings.clearHistoryBody" : "history.clearBody"),
    danger: true
  });
  if (!ok) return;
  writeHistory([]);
  state.savedId = null;
  toast("toast.cleared");
  renderCurrentView();
}

// ------------------------------------------------------------------ image / OCR
function loadImage(file) {
  return new Promise((ok, no) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => ok({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error(t("status.imageError"))); };
    img.src = url;
  });
}

function setPreview(url, w, h, name) {
  const img = $("#preview");
  const old = img.getAttribute("src");
  if (old?.startsWith("blob:") && old !== url) URL.revokeObjectURL(old);
  img.src = url;
  $("#imgbox").classList.remove("hidden");
  state.imageURL = url;
  state.imageInfo = w && h ? { w, h } : null;
  state.fileName = name || "";
  renderImageInfo();
}
function clearImage() {
  state.imageJob++;
  const img = $("#preview");
  const old = img.getAttribute("src");
  if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
  img.removeAttribute("src");
  $("#imgbox").classList.add("hidden");
  state.imageURL = null;
  state.imageInfo = null;
  state.fileName = "";
  setStatus(null);
  showProgress(false);
  renderImageInfo();
}
$("#clear-image")?.addEventListener("click", clearImage);

async function handleFile(file) {
  if (!file) return;
  const looksImage = /^image\//.test(file.type || "") || /\.(jpe?g|png|webp|bmp|gif|heic|heif)$/i.test(file.name || "");
  if (!looksImage) { setStatus("status.imageError", true); return; }
  if (file.size > 30 * 1024 * 1024) { setStatus("status.imageError", true); toast("toast.failed", true); return; }
  if (state.busy) { state.pendingFile = file; return; }

  const job = ++state.imageJob;
  state.busy = true;
  state.pendingFile = null;
  state.readings = null;
  state.viz = null; state.risk = null; state.visual = null;
  state.report = null; state.unread = null;
  state.source = "image";
  state.vizUncertain = false; state.lowConf = null;
  state.ocrUnclear = false; state.ocrFallback = false;
  state.savedId = null; state.createdAt = null; state.fromHistory = false;
  confState = null; editorMsgKey = null;
  renderHint(); renderEditorMsg();

  setView("scan", { hash: false });
  setStatus("status.preparing");
  showProgress(true);

  try {
    const { img, url } = await loadImage(file);
    if (job !== state.imageJob) { URL.revokeObjectURL(url); return; }
    setPreview(url, img.naturalWidth, img.naturalHeight, file.name);
    const r = await MRZOCR.read(img, {
      uiLang: RAMZi18n.getLang(),
      onStatus: (msg) => { if (job === state.imageJob) setStatus(msg); }
    });
    if (job !== state.imageJob) return;
    if (!r) {
      setStatus("status.noMrz", true);
      setConfState({ key: "conf.unclear" });
      setView("manual");
      return;
    }
    state.ocrUnclear = !!r.unclear;
    state.ocrFallback = !!r.fallback;
    setStatus("status.viz");
    let readings = { fields: {}, layout: null };
    try {
      readings = await MRZOCR.readVIZ(img, r.vizBand, prefs.vizLang, (n) => {
        if (job === state.imageJob) setStatus({ key: "status.vizN", params: { n } });
      });
    } catch (_) { readings = { fields: {}, layout: null }; }
    if (job !== state.imageJob) return;
    state.readings = readings;

    setStatus("status.done");
    try {
      state.visual = await KashefVisual.analyze(img, r.vizBand, readings.layout);
    } catch (_) { state.visual = null; }
    if (job !== state.imageJob) return;

    $("#l1").value = r.line1;
    $("#l2").value = r.line2;
    state.lowConf = r.lowConf;
    state.vizUncertain = r.unclear || r.fallback;
    state.source = "image";
    updateCount();

    if (r.unclear) setConfState({ key: "conf.unclear" });
    else if (r.fallback) setConfState({ key: "conf.fallback" });
    else if (r.lowConf?.length) setConfState({ key: "conf.low", params: { n: r.lowConf.length } });
    else setConfState(null);

    await runCheck();
  } catch (err) {
    if (job === state.imageJob) {
      if (err?.code === "engine") setStatus("status.engineError", true);
      else setStatusRaw(err.message || t("status.ocrError"), true);
    }
  } finally {
    if (job === state.imageJob) {
      state.busy = false;
      showProgress(false);
    }
    const next = state.pendingFile;
    state.pendingFile = null;
    if (next) handleFile(next);
  }
}
function setStatusRaw(text, err) { statusState = { raw: text, err: !!err }; renderStatus(); }

for (const id of ["#file", "#cam", "#file-alt"]) {
  $(id)?.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) handleFile(f);
  });
}
const dz = $("#drop");
if (dz) {
  ["dragenter", "dragover"].forEach((type) => dz.addEventListener(type, (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    dz.classList.add("over");
  }));
  ["dragleave", "drop"].forEach((type) => dz.addEventListener(type, (e) => {
    e.preventDefault();
    dz.classList.remove("over");
  }));
  dz.addEventListener("drop", (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFile(f);
  });
}
// Pre-warm the MRZ model the first time the scan view is opened.
let prewarmed = false;
function prewarm() {
  if (prewarmed) return;
  prewarmed = true;
  MRZOCR.getWorker("mrz").catch(() => {});
}
$$("[data-go='scan']").forEach((b) => b.addEventListener("click", prewarm, { once: true }));

// ------------------------------------------------------------------ checking
async function runCheck() {
  const line1 = ($("#l1")?.value || "").replace(/\s+/g, "");
  const line2 = ($("#l2")?.value || "").replace(/\s+/g, "");
  if (!line1 && !line2) {
    editorMsgKey = "editor.needInput";
    renderEditorMsg();
    setView("manual");
    setTimeout(() => $("#l1")?.focus(), 40);
    return;
  }
  editorMsgKey = null;
  renderEditorMsg();
  const btn = $("#go");
  const old = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${icon("clock")}<span>${esc(t("editor.checking"))}</span>`;
  }
  try {
    const report = MRZEngine.check(line1, line2, state.source, state.source === "image" ? state.lowConf : null);
    state.report = report;
    state.createdAt = new Date().toISOString();
    state.savedId = null;
    state.fromHistory = false;

    let viz = null;
    if (state.source === "image" && state.readings) {
      viz = KashefVIZ.compare(
        state.readings.fields,
        report.fields,
        {
          uncertainMRZ: state.vizUncertain || !!state.lowConf?.length ||
            report.checks.some((c) => c.id.startsWith("CD_") && c.status !== "pass"),
          sexCode: (report.lines[1] || "")[20] || "",
          lines: report.lines
        }
      );
      report.viz_comparison = viz;
    }
    state.viz = viz;
    if (state.source !== "image") state.visual = null;

    state.risk = KashefRisk.combine(report, viz, state.visual, {
      source: state.source,
      lowConf: state.lowConf,
      unclear: state.ocrUnclear,
      fallback: state.ocrFallback
    });

    if (state.source === "image") {
      $("#l1").value = report.lines[0];
      $("#l2").value = report.lines[1];
      updateCount();
    }

    // If core fields make no sense this is a bad read, not a forged passport.
    const BASIC = ["FMT_DOCTYPE", "LG_ISSUER", "LG_NATIONALITY", "LG_DOB_VALID", "LG_EXP_VALID", "LG_SEX"];
    const broken = report.checks.filter((c) => BASIC.includes(c.id) && c.status === "fail").length;
    if (state.source === "image" && broken >= 2) {
      state.unread = { n: broken };
      state.risk = null;
      state.createdAt = new Date().toISOString();
      setStatus("status.unread", true);
    } else {
      state.unread = null;
      setStatus("status.done");
    }
    renderCurrentView();
    setView("report");
  } catch (e) {
    state.report = null; state.risk = null; state.viz = null; state.unread = null;
    const box = $("#report-content");
    if (box) box.innerHTML = `<div class="status err">${esc(t("result.error", { msg: e.message }))}</div>`;
    setView("report");
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
  }
}

// ------------------------------------------------------------------ report helpers
function fieldLabel(key) { return t("fields." + key) || key; }

function fieldRows(r) {
  const f = r.fields || {};
  const natCode = f.nationality || "";
  const natName = isRtl() ? (f.nationality_ar || "") : (RAMZi18n.COUNTRY_EN[natCode] || "");
  const nationality = natCode + (natName && natName !== natCode ? " — " + natName : "");
  const sexCode = (r.lines?.[1] || "")[20] || "";
  return [
    ["fields.surname", f.surname || NA],
    ["fields.given_names", f.given_names || NA],
    ["fields.full_name", [f.given_names, f.surname].filter(Boolean).join(" ") || NA],
    ["fields.passport_no", f.passport_no || NA],
    ["fields.doc_type", (r.lines?.[0] || "")[0] && r.lines[0][0] !== "<" ? r.lines[0][0] + ((r.lines[0][1] && r.lines[0][1] !== "<") ? r.lines[0][1] : "") : NA],
    ["fields.nationality", nationality || NA],
    ["fields.issuer", f.issuer || NA],
    ["fields.dob", f.dob || NA],
    ["fields.sex", RAMZi18n.sexName(sexCode)],
    ["fields.expiry", f.expiry || NA],
    ["fields.personal_no", f.personal_no || NA]
  ];
}

function localizeSuggestion(s) {
  if (isRtl()) return s;
  let m = String(s).match(/^«(.)» في الخانة (\d+) يمكن تكون «(.)»$/);
  if (m) return `“${m[1]}” at position ${m[2]} could be “${m[3]}”`;
  m = String(s).match(/^رقم التحقق «(.)» يمكن يكون «(.)»$/);
  if (m) return `Check digit “${m[1]}” could be “${m[2]}”`;
  return s;
}

function gaugeHtml(score, level) {
  const s = Math.max(0, Math.min(100, Number(score) || 0));
  return `<div class="gauge lv-${esc(level)}">
    <svg viewBox="0 0 100 100" role="img" aria-label="${esc(t("report.risk"))}: ${s}">
      <circle class="ring-bg" cx="50" cy="50" r="45"/>
      <circle class="ring-fg" cx="50" cy="50" r="45" stroke-dasharray="${s * 2.827} 282.7"/>
    </svg>
    <div class="gauge-in"><b>${s}</b><small>${esc(t("report.riskShort"))}</small></div>
  </div>`;
}

function warningText(w) {
  if (w.layer === "viz") {
    const stage = String(w.code || "").split(".")[0];
    const key = stage === "review" ? "risk.viz.review" : "risk.viz.mismatch";
    return t(key, {
      field: fieldLabel(w.field),
      printed: w.params?.printed || NA,
      mrz: w.params?.mrz || NA,
      confidence: w.params?.confidence ?? NA
    }) + (w.deduped ? " " + t("risk.deduped") : "");
  }
  if (w.layer === "visual") return t("risk.visualSignal", { signal: t("visual.sig." + w.code + ".title"), points: w.points });
  if (w.layer === "ocr") return t("risk.ocr." + w.code, w.params || {});
  return "";
}

function observationList() {
  const out = [];
  const report = state.report;
  const fails = report.checks.filter((c) => c.status === "fail").length;
  const reads = report.checks.filter((c) => c.status === "read_error").length;
  if (fails || reads) {
    out.push({
      layer: "engine",
      marker: "i",
      points: state.risk?.layers?.mrz?.points ?? report.risk_score,
      title: t("risk.layer.mrz"),
      detail: t("risk.mrzSummary", { fails, reads })
    });
  }
  const warnings = [...(state.risk?.warnings || [])].sort((a, b) => (b.points || 0) - (a.points || 0));
  for (const w of warnings) {
    if (w.layer === "viz") {
      const stage = String(w.code || "").startsWith("review") ? "review" : "mismatch";
      out.push({
        layer: "viz", marker: "!", points: w.points,
        title: fieldLabel(w.field) + " · " + t("report.vizStatus." + stage),
        detail: warningText(w)
      });
    } else if (w.layer === "visual") {
      out.push({ layer: "visual", marker: "!", points: w.points, title: t("visual.sig." + w.code + ".title"), detail: t("visual.sig." + w.code + ".detail") });
    } else if (w.layer === "ocr") {
      out.push({ layer: "ocr", marker: "?", points: w.points, title: t("risk.layer.ocr"), detail: warningText(w) });
    }
  }
  if (!out.length) return `<p class="muted small">${esc(t("risk.noObservations"))}</p>`;
  return `<ul class="obs-list">${out.map((o) => `
    <li class="obs ${esc(o.layer)}">
      <span class="obs-marker">${esc(o.marker)}</span>
      <div class="obs-body"><b>${esc(o.title)}</b><p>${esc(o.detail)}</p></div>
      <span class="sig-pts">${esc(t("risk.points", { n: Math.round((o.points || 0) * 10) / 10 }))}</span>
    </li>`).join("")}</ul>`;
}

// Older saved snapshots carry fewer properties per row; fill the gaps from
// what they do have, never with made-up values.
function vizRowView(x) {
  const mrzAvailable = x.mrzAvailable !== false;
  const detected = x.detected != null ? !!x.detected : !!x.viz;
  const mrzPresent = x.mrzPresent != null ? !!x.mrzPresent : !!(x.mrz && mrzAvailable);
  let source = x.source;
  if (!source) source = detected && mrzAvailable && mrzPresent ? "both" : detected ? "viz" : mrzPresent ? "mrz" : "none";
  return { ...x, mrzAvailable, detected, mrzPresent, source };
}
// Gray covers both "nothing was read" and "no MRZ counterpart"; the source
// badge and the reason line say which of the two it is.
const vizStatusClass = (status) => (status === "info" ? "unread" : status);
const vizStatusLabel = (status) => t("report.vizStatus." + (status === "info" ? "unread" : status));

function vizTableHtml(rows) {
  if (!rows || !rows.length) return "";
  const views = rows.map(vizRowView);
  const head = [
    ["report.viz.field"], ["report.viz.source"], ["report.viz.printed"], ["report.viz.mrz"],
    ["report.vizConfidence"], ["report.viz.comparison"]
  ].map(([k]) => `<th scope="col">${esc(t(k))}</th>`).join("");
  const label = (k) => esc(t(k));
  const body = views.map((x) => {
    const conf = x.confidence == null ? null : Math.round(x.confidence);
    const confCls = conf == null ? "" : conf < 50 ? "vlow" : conf < 70 ? "low" : "";
    const reason = t("report.vizReason." + x.reason);
    const printed = x.detected
      ? `${esc(x.viz)}${x.vizNormalized ? ` <small class="norm" dir="ltr">→ ${esc(x.vizNormalized)}</small>` : ""}${x.derivedFromParts ? ` <small class="muted">${esc(t("report.viz.fromFull"))}</small>` : ""}`
      : `<span class="muted na">${esc(t("report.viz.notDetected"))}</span>`;
    const mrz = !x.mrzAvailable
      ? `<span class="muted na">${esc(t("report.viz.notInMrz"))}</span>`
      : x.mrzPresent ? esc(x.mrz) : `<span class="muted na">${esc(t("report.viz.mrzEmpty"))}</span>`;
    const confCell = conf == null
      ? `<span class="muted" title="${esc(t("report.viz.noConfidence"))}">${NA}</span>`
      : `<span class="conf-bar ${confCls}"><i style="width:${conf}%"></i></span>${conf}%`;
    const src = x.source;
    return `<tr class="row-${esc(vizStatusClass(x.status))}${x.detail ? " row-detail" : ""}">
        <th scope="row" data-label="${label("report.viz.field")}">${x.detail ? `<span class="indent">${esc(fieldLabel(x.key))}</span>` : esc(fieldLabel(x.key))}</th>
        <td data-label="${label("report.viz.source")}"><span class="src src-${esc(src)}">${esc(t("viz.src." + src))}</span></td>
        <td class="cell-printed" data-label="${label("report.viz.printed")}" dir="auto">${printed}</td>
        <td class="cell-mrz" data-label="${label("report.viz.mrz")}" dir="auto">${mrz}</td>
        <td class="cell-conf" data-label="${label("report.vizConfidence")}">${confCell}</td>
        <td data-label="${label("report.viz.comparison")}"><span class="badge ${esc(vizStatusClass(x.status))}">${esc(vizStatusLabel(x.status))}</span><span class="reason">${esc(reason)}</span></td>
      </tr>`;
  }).join("");
  const legend = [["match", "match"], ["mismatch", "mismatch"], ["review", "review"], ["unread", "unread"]]
    .map(([cls, k]) => `<span><i class="lg lg-${cls}"></i>${esc(t("viz.legend." + k))}</span>`).join("");
  return `<div class="table-wrap"><table class="viz-table">
    <thead><tr>${head}</tr></thead>
    <tbody>${body}</tbody>
  </table></div>
  <div class="legend">${legend}</div>
  <p class="muted small viz-note">${esc(t("report.viz.confNote"))}</p>`;
}

// ------------------------------------------------------------------ report view
function renderReport() {
  const box = $("#report-content");
  if (!box) return;
  if (!state.report) {
    box.innerHTML = `<div class="card empty-state">
      <span class="pill-icon">${icon("report")}</span>
      <h2>${esc(t("report.emptyTitle"))}</h2>
      <p>${esc(t("report.emptyBody"))}</p>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary" data-go="scan">${icon("camera")}<span>${esc(t("report.goScan"))}</span></button>
        <button type="button" class="btn btn-ghost" data-go="manual">${icon("keyboard")}<span>${esc(t("report.goManual"))}</span></button>
      </div>
    </div>`;
    return;
  }
  if (state.unread) {
    box.innerHTML = `<div class="card card-warn">
      <h2>${esc(t("result.imageUnreadTitle"))}</h2>
      <p>${esc(t("result.imageUnreadBody", { n: state.unread.n }))}</p>
      <p class="muted small">${esc(t("result.imageUnreadTip"))}</p>
      <div class="report-actions">
        <button type="button" class="btn btn-primary" data-go="scan">${icon("camera")}<span>${esc(t("report.goScan"))}</span></button>
        <button type="button" class="btn btn-ghost" data-go="manual">${icon("keyboard")}<span>${esc(t("report.goManual"))}</span></button>
      </div>
    </div>`;
    return;
  }

  const r = state.report;
  const score = scoreOfCurrent();
  const level = levelOfCurrent();
  const summary = combinedSummary(r, state.viz, state.visual);
  const order = { fail: 0, read_error: 1, warn: 2, pass: 3 };
  const checks = [...r.checks].sort((a, b) => order[a.status] - order[b.status]);
  const rows = fieldRows(r);
  const fixes = r.ocr_fixes?.length
    ? `<p class="fixes">${esc(t("report.fixes", { n: r.ocr_fixes.length }))} ${r.ocr_fixes.slice(0, 8).map((x) => `<span>${esc(x.from)}→${esc(x.to)}</span>`).join(" ")}</p>`
    : "";
  const layers = state.risk?.layers || { mrz: { points: r.risk_score }, viz: { points: 0 }, visual: { points: 0 }, ocr: { points: 0 } };
  const layerDefs = [
    ["mrz", layers.mrz.points, t("risk.layerDesc.mrz")],
    ["viz", layers.viz.points, t("risk.layerDesc.viz")],
    ["visual", layers.visual.points, t("risk.layerDesc.visual")],
    ["ocr", layers.ocr.points, t("risk.layerDesc.ocr")]
  ];
  const vizRows = state.viz || [];
  const vizCounted = vizScored(vizRows);
  const mismatches = vizCounted.filter((x) => x.status === "mismatch").length;
  const reviews = vizCounted.filter((x) => x.status === "review").length;
  const compared = vizCounted.filter((x) => x.status === "match" || x.status === "mismatch" || x.status === "review").length;
  const visualSignals = (state.visual?.signals || []).filter((s) => s.type === "manipulation");

  box.innerHTML = `
  <div class="report-top">
    <div class="verdict-hero lv-${esc(level)}">
      ${gaugeHtml(score, level)}
      <div class="verdict-copy">
        <span class="badge lv-${esc(level)}">${esc(t("report.verdictLabel"))}: ${esc(RAMZi18n.levelName(level))}</span>
        <h3>${esc(t("report.verdictTitle"))}</h3>
        <p>${esc(summary)}</p>
        <div class="report-meta">
          <div><span>${esc(t("report.source"))}</span><b>${esc(t("report.source." + (state.source === "image" ? "image" : "text")))}</b></div>
          <div><span>${esc(t("report.time"))}</span><b>${esc(fmtTime(state.createdAt))}</b></div>
          <div><span>${esc(t("report.checksPassed", { pass: r.counts.pass, total: r.counts.total }))}</span><b>${r.counts.pass}/${r.counts.total}</b></div>
          ${state.source === "image" && state.fileName ? `<div><span>${esc(t("scan.preview"))}</span><b>${esc(state.fileName)}</b></div>` : ""}
        </div>
      </div>
    </div>
    <div class="card">
      <h2>${esc(t("report.layersTitle"))}</h2>
      <p class="muted small">${esc(t("report.layersDesc"))}</p>
      <div class="layer-list">
        ${layerDefs.map(([key, pts, desc]) => `
          <div class="layer-row ${esc(key)}">
            <span class="layer-name">${esc(t("risk.layer." + key))}</span>
            <span class="layer-pts">${esc(t("risk.points", { n: Math.round((pts || 0) * 10) / 10 }))}</span>
            <span class="layer-bar"><i style="width:${Math.min(100, Math.max(0, pts || 0))}%"></i></span>
            <span class="layer-desc">${esc(desc)}</span>
          </div>`).join("")}
      </div>
    </div>
  </div>

  <div class="card">
    <h2>${esc(t("report.obsTitle"))}</h2>
    <p class="muted small">${esc(t("report.obsDesc"))}</p>
    ${observationList()}
  </div>

  ${vizRows.length ? `<div class="card">
    <div class="card-head"><h2>${esc(t("report.vizTitle"))}</h2>
      <span class="badge ${mismatches ? "mismatch" : reviews ? "review" : compared ? "match" : "unread"}">${esc(mismatches ? t("report.vizStatus.mismatch") : reviews ? t("report.vizStatus.review") : compared ? t("report.vizStatus.match") : t("report.vizStatus.unread"))}</span>
    </div>
    <p class="muted small">${esc(t("report.vizDesc"))}</p>
    ${vizTableHtml(vizRows)}
  </div>` : ""}

  <div class="card">
    <div class="card-head">
      <h2>${esc(t("report.visualTitle"))}</h2>
      ${state.visual ? `<button type="button" class="btn btn-ghost btn-sm" data-action="open-visual">${icon("eye")}<span>${esc(t("report.openVisual"))}</span></button>` : ""}
    </div>
    ${state.visual ? `
      <p class="muted small">${esc(t("report.visualDesc"))}</p>
      <div class="metrics-grid">
        <div class="metric-box"><span>${esc(t("visual.score"))}</span><b>${Number(state.visual.score) || 0}</b></div>
        <div class="metric-box"><span>${esc(t("visual.imageSignals"))}</span><b>${visualSignals.length}</b></div>
      </div>
      ${visualSignals.length
        ? `<ul class="signal-list" style="margin-top:.6rem">${visualSignals.slice(0, 4).map((s) => `<li class="signal ${esc(s.severity)}"><span class="sig-dot"></span><div><b>${esc(t("visual.sig." + s.id + ".title"))}</b><p>${esc(t("visual.sig." + s.id + ".detail"))}</p></div><span class="sig-pts">${esc(t("risk.points", { n: s.points }))}</span></li>`).join("")}</ul>`
        : `<p class="muted small">${esc(t("visual.noManipulation"))}</p>`}
    ` : `<p class="muted small">${esc(t("visual.emptyBody"))}</p>`}
  </div>

  <details class="report-section" open>
    <summary><span>${esc(t("report.fieldsTitle"))}</span><span class="summary-right">${esc(t("report.source." + (state.source === "image" ? "image" : "text")))}${icon("chevron")}</span></summary>
    <div class="details-body">
      <div class="table-wrap"><table>${rows.map(([k, v]) => `<tr><th>${esc(t(k))}</th><td class="v">${esc(v)}</td></tr>`).join("")}</table></div>
    </div>
  </details>

  <details class="report-section">
    <summary><span>${esc(t("report.mrzTitle"))}</span><span class="summary-right">${esc(t("report.mrzToggle"))}${icon("chevron")}</span></summary>
    <div class="details-body">
      <div class="mrzview">${mrzHtml(r.lines, r.checks)}</div>
      <div class="legend">
        <span><i style="background:var(--red)"></i>${esc(t("report.legendFail"))}</span>
        <span><i style="background:var(--amber)"></i>${esc(t("report.legendRead"))}</span>
        <span><i style="background:var(--teal-700)"></i>${esc(t("report.legendWarn"))}</span>
      </div>
      ${fixes}
    </div>
  </details>

  <details class="report-section">
    <summary><span>${esc(t("report.checksTitle", { n: r.counts.total }))}</span><span class="summary-right">${esc(t("report.checksDesc"))}${icon("chevron")}</span></summary>
    <div class="details-body">
      <ul class="checks">
      ${checks.map((c) => `<li>
        <span class="ic-status ${esc(c.status)}">${c.status === "pass" ? "✓" : c.status === "fail" ? "✗" : c.status === "read_error" ? "?" : "!"}</span>
        <div class="check-body">${esc(RAMZi18n.checkMessage(c, r))}
          ${c.expected != null && c.status !== "pass" ? `<small>${esc(t("report.expected"))}: <b>${esc(c.expected)}</b> · ${esc(t("report.found"))}: <b>${esc(c.found)}</b></small>` : ""}
          ${(c.suggestions || []).length ? `<div class="sugg">${c.suggestions.map((x) => esc(localizeSuggestion(x))).join(" · ")}</div>` : ""}
          <small class="check-id" dir="ltr">${esc(c.id)}</small>
        </div>
      </li>`).join("")}
      </ul>
    </div>
  </details>

  <div class="card">
    <h2>${esc(t("report.actionsTitle"))}</h2>
    <div class="report-actions">
      <button type="button" class="btn btn-primary" data-action="save-history" ${state.savedId ? "disabled" : ""}>${icon("save")}<span>${esc(state.savedId ? t("report.savedBadge") : t("report.saveHistory"))}</span></button>
      <button type="button" class="btn btn-soft" data-action="download-json">${icon("download")}<span>${esc(t("report.downloadJson"))}</span></button>
      <button type="button" class="btn btn-soft" data-action="download-html">${icon("download")}<span>${esc(t("report.downloadHtml"))}</span></button>
      <button type="button" class="btn btn-ghost" data-action="print">${icon("print")}<span>${esc(t("report.exportPdf"))}</span></button>
      <button type="button" class="btn btn-ghost" data-action="new-scan">${icon("scan")}<span>${esc(t("report.newScan"))}</span></button>
    </div>
    <p class="disc">${esc(t("report.disclaimer"))}</p>
  </div>`;
}

// ------------------------------------------------------------------ visual view
function renderVisual() {
  const box = $("#visual-content");
  if (!box) return;
  if (!state.visual || state.source !== "image") {
    box.innerHTML = `<div class="card empty-state">
      <span class="pill-icon">${icon("eye")}</span>
      <h2>${esc(t("visual.emptyTitle"))}</h2>
      <p>${esc(t("visual.emptyBody"))}</p>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary" data-go="scan">${icon("camera")}<span>${esc(t("visual.runScan"))}</span></button>
        <button type="button" class="btn btn-ghost" data-go="manual">${icon("keyboard")}<span>${esc(t("visual.runManual"))}</span></button>
      </div>
    </div>`;
    return;
  }
  const v = state.visual;
  const signals = v.signals || [];
  const imageSignals = signals.filter((s) => s.type === "manipulation" && s.view !== "visual");
  const layoutSignals = signals.filter((s) => s.type === "manipulation" && s.view === "visual");
  const quality = signals.filter((s) => s.type === "quality");
  const metrics = v.metrics || {};
  const metricDefs = [
    ["sharpness", metrics.sharpness],
    ["brightness", metrics.brightness],
    ["contrast", metrics.contrast],
    ["compression", metrics.compression],
    ["elaPeak", metrics.elaPeak],
    ["background", metrics.background],
    ["noiseSpread", metrics.noiseSpread],
    ["fontHeightVariation", metrics.fontHeightVariation],
    ["baselineShift", metrics.baselineShift],
    ["spacingVariation", metrics.spacingVariation]
  ].filter(([, value]) => value != null);

  const signalHtml = (list, emptyKey) => list.length
    ? `<ul class="signal-list">${list.map((s) => `
        <li class="signal ${esc(s.severity)}">
          <span class="sig-dot"></span>
          <div><b>${esc(t("visual.sig." + s.id + ".title"))}</b><p>${esc(t("visual.sig." + s.id + ".detail"))}</p></div>
          <span class="sig-pts">${esc(t("risk.points", { n: s.points || 0 }))}</span>
        </li>`).join("")}</ul>`
    : `<p class="muted small">${esc(t(emptyKey))}</p>`;

  box.innerHTML = `
    <div class="visual-grid">
      <div class="card">
        <div class="card-head">
          <h2>${esc(t("visual.overlay"))}</h2>
          <span class="badge ${v.score ? "review" : "match"}">${esc(t("visual.score"))}: ${Number(v.score) || 0}</span>
        </div>
        ${state.imageURL ? `
          <div class="overlay-wrap"><canvas id="visual-canvas" aria-label="${esc(t("visual.overlay"))}"></canvas></div>
          <div class="overlay-legend">
            <span><i style="background:var(--red)"></i>${esc(t("visual.region.ela"))}</span>
            <span><i style="background:var(--amber)"></i>${esc(t("visual.region.background"))}</span>
            <span><i style="background:var(--gold)"></i>${esc(t("visual.region.noise"))}</span>
          </div>
          <p class="hint">${esc(t("visual.overlayLegend"))}</p>`
        : `<p class="muted small">${esc(t("visual.emptyBody"))}</p>`}
        <p class="disc">${esc(t("visual.disclaimer"))}</p>
      </div>
      <div class="card">
        <h2>${esc(t("visual.imageSignals"))}</h2>
        ${signalHtml(imageSignals, "visual.noManipulation")}
        <h2 style="margin-top:1rem">${esc(t("visual.layoutSignals"))}</h2>
        ${signalHtml(layoutSignals, "visual.noManipulation")}
        <h2 style="margin-top:1rem">${esc(t("visual.qualitySignals"))}</h2>
        ${signalHtml(quality, "visual.noQuality")}
      </div>
    </div>

    <div class="card">
      <h2>${esc(t("dash.workflowTitle"))}</h2>
      <div class="metrics-grid">
        ${metricDefs.map(([key, value]) => `<div class="metric-box"><span>${esc(t("visual.metric." + key))}</span><b>${esc(String(value))}</b></div>`).join("")}
      </div>
    </div>`;

  if (state.imageURL) drawOverlay();
}

function drawOverlay() {
  const canvas = $("#visual-canvas");
  if (!canvas || !state.imageURL) return;
  const img = new Image();
  img.onload = () => {
    const maxW = 900;
    const scale = Math.min(1, maxW / img.naturalWidth);
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const palette = {
      ela: { fill: "rgba(199,70,70,.26)", stroke: "#C74646" },
      background: { fill: "rgba(217,154,50,.24)", stroke: "#D99A32" },
      noise: { fill: "rgba(198,167,107,.28)", stroke: "#C6A76B" }
    };
    for (const r of state.visual?.regions || []) {
      const p = palette[r.type] || palette.noise;
      const x = r.x * w, y = r.y * h, rw = Math.max(8, r.w * w), rh = Math.max(8, r.h * h);
      ctx.fillStyle = p.fill;
      ctx.fillRect(x, y, rw, rh);
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = Math.max(2, Math.round(w / 380));
      ctx.strokeRect(x, y, rw, rh);
    }
  };
  img.src = state.imageURL;
}

// ------------------------------------------------------------------ history view
function renderHistory() {
  const box = $("#history-content");
  const clearBtn = $("#clear-history");
  if (!box) return;
  const list = historyList();
  if (clearBtn) clearBtn.hidden = !list.length;
  if (!list.length) {
    box.innerHTML = `<div class="card empty-state">
      <span class="pill-icon">${icon("clock")}</span>
      <h2>${esc(t("history.emptyTitle"))}</h2>
      <p>${esc(t("history.emptyBody"))}</p>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary" data-go="scan">${icon("camera")}<span>${esc(t("report.goScan"))}</span></button>
      </div>
    </div>`;
    return;
  }
  box.innerHTML = `
    <p class="muted small">${esc(t("history.count", { n: list.length }))} · ${esc(t("history.localNote"))}</p>
    <div class="history-list">
      ${list.map((h) => {
        const lvl = h.risk?.level || h.report?.level || "clean";
        const score = Number(h.risk?.score ?? h.report?.risk_score ?? 0);
        const f = h.report?.fields || {};
        const name = [f.given_names, f.surname].filter(Boolean).join(" ") || t("history.noName");
        return `<div class="card history-card">
          <div class="history-main">
            <b>${esc(name)}</b>
            <small dir="ltr">${esc(t("history.passport"))}: ${esc(f.passport_no || NA)} · ${esc(t("history.savedAt"))}: ${esc(fmtTime(h.createdAt))}</small>
            <small>${esc(t("report.source." + (h.source === "image" ? "image" : "text")))} · ${esc(t("report.passed", { pass: h.report?.counts?.pass ?? 0, total: h.report?.counts?.total ?? 0 }))}</small>
          </div>
          <div class="history-side">
            <span class="badge lv-${esc(lvl)}">${esc(RAMZi18n.levelName(lvl))}</span>
            <span class="history-score" style="color:${scoreColor(lvl)}">${score}</span>
            <button type="button" class="btn btn-ghost btn-sm" data-action="open-history" data-id="${esc(h.id)}">${icon("open")}<span>${esc(t("history.open"))}</span></button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="download-history" data-id="${esc(h.id)}">${icon("download")}<span>${esc(t("history.download"))}</span></button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-history" data-id="${esc(h.id)}">${icon("trash")}<span>${esc(t("history.delete"))}</span></button>
          </div>
        </div>`;
      }).join("")}
    </div>`;
}

// ------------------------------------------------------------------ settings
function renderSettings() {
  const list = historyList();
  const clearHistoryBtn = $("#settings-clear-history");
  if (clearHistoryBtn) clearHistoryBtn.disabled = !list.length;
  const version = $("#settings-version");
  if (version) version.textContent = `RAMZ · v6 · 2026-12-12 · ${t("settings.localOnly")}`;
  refreshVizSelects();
}
$("#clear-history")?.addEventListener("click", () => clearHistory(false));
$("#settings-clear-history")?.addEventListener("click", () => clearHistory(true));
$("#settings-clear-all")?.addEventListener("click", async () => {
  const ok = await confirmDialog({ title: t("settings.clearAllTitle"), body: t("settings.clearAllBody"), danger: true });
  if (!ok) return;
  try {
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(PREFS_KEY);
    localStorage.removeItem("ramz-lang");
    localStorage.removeItem(SIDEBAR_KEY);
  } catch (_) {}
  prefs.vizLang = "eng";
  applySidebarState(false, false);
  state.savedId = null;
  RAMZi18n.setLang("ar");
  onLangChange();
  toast("toast.cleared");
});

// ------------------------------------------------------------------ downloads
function downloadBlob(name, blob) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast("toast.downloaded");
}

function exportObject(snapshot) {
  const report = snapshot.report;
  const viz = snapshot.viz || [];
  const risk = snapshot.risk;
  const visual = snapshot.visual;
  return {
    app: "RAMZ",
    schema: 6,
    report_id: snapshot.id || null,
    generated_at: snapshot.createdAt || new Date().toISOString(),
    report_language: RAMZi18n.getLang(),
    source: snapshot.source || "text",
    level: risk?.level || report.level,
    level_display: RAMZi18n.levelName(risk?.level || report.level),
    risk_score: risk?.score ?? report.risk_score,
    summary_display: combinedSummary(report, viz, visual),
    risk: risk || null,
    fields: report.fields,
    fields_display: Object.fromEntries(fieldRows(report).map(([k, v]) => [t(k), v])),
    viz_comparison: viz.map(vizRowView).map((x) => ({
      key: x.key,
      field: t("fields." + x.key),
      source: x.source,
      printed: x.viz,
      printed_normalized: x.vizNormalized || null,
      mrz: x.mrzAvailable ? (x.mrz || null) : null,
      status: x.status,
      status_display: vizStatusLabel(x.status),
      reason: x.reason,
      confidence: x.confidence,
      severity: x.severity,
      detail_of_full_name: !!x.detail
    })),
    visual: visual || null,
    checks: report.checks.map((c) => ({ ...c, message_display: RAMZi18n.checkMessage(c, report) })),
    counts: report.counts,
    disclaimer: t("report.disclaimer"),
    limitations: [
      "The result is a suspicion indicator, not a legal verdict.",
      "Visual signals can be caused by camera, lighting or compression.",
      "A skilled forger who recomputes check digits may not be detected by the MRZ alone."
    ]
  };
}

function currentSnapshot() {
  const snap = snapshotCurrent();
  return snap ? exportObject(snap) : null;
}

function downloadJSON() {
  const out = currentSnapshot();
  if (!out) { toast("toast.noReport"); return; }
  const name = `ramz-report-${(out.fields.passport_no || "mrz").replace(/[^A-Z0-9]/gi, "") || "mrz"}.json`;
  downloadBlob(name, new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
}

function downloadSaved(id) {
  const h = findSaved(id);
  if (!h) { toast("toast.failed", true); return; }
  const out = exportObject(h);
  const name = `ramz-report-${(out.fields?.passport_no || "mrz").replace(/[^A-Z0-9]/gi, "") || "mrz"}.json`;
  downloadBlob(name, new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
}

function buildHTMLReport(snapshot) {
  const out = exportObject(snapshot);
  const r = snapshot.report;
  const level = out.level;
  const dir = isRtl() ? "rtl" : "ltr";
  const color = { clean: "#27864A", notice: "#D99A32", suspicious: "#C74646", high: "#C74646" }[level] || "#123D3A";
  const vizRows = (out.viz_comparison || []).map((x) => `<tr>
    <th>${esc(x.field)}</th><td>${esc(t("viz.src." + x.source))}</td><td>${esc(x.printed || NA)}</td><td>${esc(x.mrz || NA)}</td>
    <td>${x.confidence == null ? NA : esc(Math.round(x.confidence)) + "%"}</td>
    <td>${esc(x.status_display || t("report.vizStatus." + x.status))}</td>
  </tr>`).join("");
  const checks = r.checks.map((c) => `<tr><td>${esc(c.id)}</td><td>${esc(RAMZi18n.checkMessage(c, r))}</td><td>${esc(c.status)}</td></tr>`).join("");
  const fields = out.fields_display ? Object.entries(out.fields_display).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("") : "";
  const observations = (out.risk?.warnings || []).map((w) => `<li>${esc(warningText(w))}</li>`).join("");
  const visual = out.visual
    ? `<h2>${esc(t("report.visualTitle"))}</h2>
       <p>${esc(t("visual.score"))}: <b>${Number(out.visual.score) || 0}</b></p>
       <ul>${(out.visual.signals || []).filter((s) => s.type === "manipulation").map((s) => `<li><b>${esc(t("visual.sig." + s.id + ".title"))}</b> — ${esc(t("visual.sig." + s.id + ".detail"))}</li>`).join("") || `<li>${esc(t("visual.noManipulation"))}</li>`}</ul>`
    : "";
  return `<!doctype html>
<html lang="${isRtl() ? "ar" : "en"}" dir="${dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>RAMZ — ${esc(t("report.title"))}</title>
<style>
  body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;margin:0;background:#F7F2E8;color:#16302D;line-height:1.5}
  main{max-width:900px;margin:0 auto;padding:32px 20px}
  .head{display:flex;align-items:center;gap:16px;border-bottom:3px solid #123D3A;padding-bottom:14px;margin-bottom:20px}
  .logo{width:58px;height:58px;border-radius:12px;background:#fff;border:1px solid #E2DAC9;display:grid;place-items:center;font-weight:800;color:#123D3A;letter-spacing:.12em}
  h1{font-size:22px;margin:0}
  h2{font-size:15px;margin:22px 0 8px;color:#123D3A}
  .verdict{background:#fff;border:1px solid #E2DAC9;border-inline-start:6px solid ${color};border-radius:12px;padding:16px 20px;margin:18px 0}
  .score{font-size:38px;font-weight:800;color:${color}}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #E2DAC9;font-size:13px}
  th,td{padding:7px 9px;border-bottom:1px solid #EDE7DA;text-align:start;vertical-align:top}
  thead th{background:#FBF8F1;font-size:11px;text-transform:uppercase;letter-spacing:.05em}
  .badge{display:inline-block;background:${color};color:#fff;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700}
  .muted{color:#4C615D;font-size:12px}
  ul{padding-inline-start:20px}
  footer{margin-top:28px;border-top:1px solid #E2DAC9;padding-top:10px;font-size:11px;color:#4C615D}
  .mrz{font-family:Consolas,monospace;background:#FBF8F1;border:1px solid #E2DAC9;padding:10px;white-space:pre-wrap;word-break:break-all;direction:ltr;text-align:left;font-size:12px}
</style></head><body><main>
  <div class="head"><div class="logo">RAMZ</div><div><h1>${esc(t("report.title"))}</h1><div class="muted">RAMZ · ${esc(t("brand.tagline"))}</div></div></div>
  <div class="verdict">
    <span class="badge">${esc(RAMZi18n.levelName(level))}</span>
    <div class="score">${out.risk_score} <span style="font-size:14px;color:#4C615D">/ 100</span></div>
    <p>${esc(out.summary_display)}</p>
    <div class="muted">${esc(t("report.source"))}: ${esc(out.source === "image" ? t("report.source.image") : t("report.source.text"))} · ${esc(t("report.time"))}: ${esc(fmtTime(snapshot.createdAt))}</div>
  </div>
  <h2>${esc(t("report.obsTitle"))}</h2>
  <ul>${observations || `<li>${esc(t("risk.noObservations"))}</li>`}</ul>
  ${vizRows ? `<h2>${esc(t("report.vizTitle"))}</h2><table><thead><tr><th>${esc(t("report.viz.field"))}</th><th>${esc(t("report.viz.source"))}</th><th>${esc(t("report.viz.printed"))}</th><th>${esc(t("report.viz.mrz"))}</th><th>${esc(t("report.vizConfidence"))}</th><th>${esc(t("report.viz.comparison"))}</th></tr></thead><tbody>${vizRows}</tbody></table>` : ""}
  ${visual}
  <h2>${esc(t("report.fieldsTitle"))}</h2>
  <table><tbody>${fields}</tbody></table>
  <h2>${esc(t("report.mrzTitle"))}</h2>
  <div class="mrz">${esc((r.lines || []).join("\n"))}</div>
  <h2>${esc(t("report.checksTitle", { n: r.counts.total }))}</h2>
  <table><thead><tr><th>ID</th><th>${esc(t("report.resultLabel"))}</th><th>${esc(t("common.status"))}</th></tr></thead><tbody>${checks}</tbody></table>
  <footer>${esc(t("report.disclaimer"))}<br>${esc(t("visual.disclaimer"))}</footer>
</main></body></html>`;
}

function downloadHTML() {
  if (!state.report || state.unread) { toast("toast.noReport"); return; }
  const snap = snapshotCurrent();
  if (!snap) { toast("toast.noReport"); return; }
  const name = `ramz-report-${(state.report.fields?.passport_no || "mrz").replace(/[^A-Z0-9]/gi, "") || "mrz"}.html`;
  downloadBlob(name, new Blob([buildHTMLReport(snap)], { type: "text/html;charset=utf-8" }));
}

// ------------------------------------------------------------------ benchmark stats
async function loadStats(force) {
  const box = $("#stats");
  if (!box) return;
  if (statsData && !force) { renderStats(); return; }
  try {
    const res = await fetch("eval_results.json", { cache: "no-cache" });
    const s = await res.json();
    if (!s.by_type) { box.textContent = t("stats.run"); return; }
    statsData = s;
    renderStats();
  } catch (_) {
    box.textContent = t("stats.error");
  }
}
function renderStats() {
  const s = statsData;
  const box = $("#stats");
  if (!s || !box) return;
  const locale = isRtl() ? "ar-EG" : "en-US";
  box.innerHTML = `
    <p>${esc(t("stats.clean", { n: Number(s.clean_samples || 0).toLocaleString(locale), rate: s.false_positive_rate }))}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>${esc(t("stats.tamperHeader", { n: Number(s.tamper_samples_per_type || 0).toLocaleString(locale) }))}</th><th>${esc(t("stats.detected"))}</th></tr></thead>
      <tbody>${s.by_type.map((x) => `<tr>
        <td>${esc(t("stats.type." + x.type) === "stats.type." + x.type ? x.label : t("stats.type." + x.type))}<div class="bar"><i style="width:${Number(x.flagged) || 0}%"></i></div></td>
        <td><b>${x.flagged}%</b></td>
      </tr>`).join("")}</tbody>
    </table></div>`;
}

// ------------------------------------------------------------------ boot
(function boot() {
  renderImageInfo();
  const initial = location.hash.slice(1);
  const start = VIEWS.includes(initial) ? initial : "dashboard";
  if (state.view !== start) {
    state.view = start;
    for (const v of $$(".view")) v.classList.toggle("active", v.dataset.view === start);
    for (const n of $$(".nav-item")) {
      const on = n.dataset.view === start;
      n.classList.toggle("active", on);
      n.setAttribute("aria-current", on ? "page" : "false");
    }
  }
  renderCurrentView();
  renderSettings();
  moveNavIndicator();
  syncSidebarLabels();
  // enable the sliding animation only after the first position is set
  requestAnimationFrame(() => requestAnimationFrame(() => $(".side-nav")?.classList.add("ready")));
})();
