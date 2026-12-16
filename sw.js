// Réseau d'abord (pour recevoir les mises à jour, en revalidant toujours le cache HTTP), cache en secours hors ligne.
// Les vidéos ne passent pas par ici : elles sont dans IndexedDB.
const CACHE = "danse-revisions-v18";
const FILES = ["./", "index.html", "style.css", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "app.js", "util.js", "db.js", "model.js", "library.js", "importer.js", "folder.js", "data.js",
  "player.js", "pstate.js", "marks.js", "counts.js", "review.js", "edit.js", "angles.js", "sync.js", "passes.js", "catalogue.js", "config.js", "gdrive.js", "cloud.js", "ui.js", "journal.js", "tempo.js", "chapters.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
