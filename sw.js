"use strict";
const prefix = "ramz-offline-" + new URL(self.registration.scope).pathname + "-";
const version = prefix + "20261213-11";
const url = (path) => new URL(path, self.registration.scope).href;
const assets = [
  "./", "index.html", "style.css?v=10", "engine.js?v=10", "viz.js?v=10",
  "visual.js?v=10", "risk.js?v=10", "i18n.js?v=10", "ocr.js?v=10",
  "app.js?v=10", "pwa.js?v=10", "eval_results.json",
  "manifest.webmanifest", "icons/ramz-logo.jpeg",
  "icons/ramz-192.png", "icons/ramz-512.png",
  "vendor/tesseract/tesseract.min.js", "vendor/tesseract/worker.min.js",
  "vendor/tesseract/tesseract-core-lstm.wasm.js",
  "tessdata/mrz.traineddata",
  ...["eng", "ara", "fra", "spa", "deu"].map((lang) => "tessdata/" + lang + ".traineddata.gz")
];
const known = new Set(assets.map(url));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(version).then(async (cache) => {
    await cache.addAll(assets.map((path) => new Request(url(path), { cache: "reload", redirect: "error" })));
    await self.skipWaiting();
  }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;

  // Any in-scope navigation gets the cached app shell, including URLs with a
  // query string (for example "/?source=pwa") while offline.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(version);
      const shell = await cache.match(url("index.html"));
      return shell && !shell.redirected ? shell : fetch(request);
    })().catch(() => fetch(request)));
    return;
  }

  if (known.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(version);
      return (await cache.match(request.url)) || fetch(request);
    })());
  }
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
