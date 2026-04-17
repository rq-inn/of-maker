const CACHE_NAME = "outline-font-maker-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./language.csv",
  "./message.csv",
  "./manifest.json",
  "./images/icon-64.png",
  "./images/icon-192.png",
  "./images/icon-512.png",
  "./images/rq-inn-logo.png",
  "./vendor/opentype.js",
  "./vendor/potrace-bundle.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    ))
  );
});

self.addEventListener("fetch", (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
