"use strict";
(() => {
  const state = document.querySelector("#offline-status");
  const buttons = [...document.querySelectorAll("#install-app, #install-app-settings")];
  const t = (key) => (window.RAMZi18n ? RAMZi18n.t(key) : key);
  let prompt = null;
  let mode = { key: "offline.preparing", cls: "" };

  function render() {
    if (!state) return;
    state.textContent = t(mode.key);
    state.className = "offline-pill" + (mode.cls ? " " + mode.cls : "");
    state.title = mode.key === "offline.ready" ? t("offline.hint") : "";
  }
  function setMode(key, cls) { mode = { key, cls: cls || "" }; render(); }
  window.addEventListener("ramz-lang", render);

  if (!("serviceWorker" in navigator)) {
    setMode("offline.unsupported", "warn");
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event;
    buttons.forEach((b) => { b.hidden = false; });
  });
  buttons.forEach((button) => button.addEventListener("click", async () => {
    if (!prompt) return;
    const current = prompt;
    prompt = null;
    buttons.forEach((b) => { b.hidden = true; });
    await current.prompt();
  }));
  window.addEventListener("appinstalled", () => {
    buttons.forEach((b) => { b.hidden = true; });
  });

  navigator.serviceWorker.register("./sw.js").then((reg) => {
    const ready = () => setMode("offline.ready");
    const stateFor = (worker) => {
      if (!worker) return;
      const update = () => {
        if (worker.state === "activated") ready();
        if (worker.state === "redundant" && !reg.active) setMode("offline.failed", "err");
      };
      worker.addEventListener("statechange", update);
      update();
    };
    if (reg.active?.state === "activated") ready();
    else stateFor(reg.installing || reg.waiting);
    reg.addEventListener("updatefound", () => stateFor(reg.installing));
  }).catch(() => setMode("offline.failed", "err"));

  render();
})();
