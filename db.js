// Stockage local (IndexedDB) : les fiches dans "meta", les fichiers vidéo dans "blobs", les réglages dans "settings".
// Une vidéo est identifiée par sa taille et son nom, pour retrouver ses notes sur un autre appareil.

const DB_NAME = "danse-revisions";
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "id" });
        if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs", { keyPath: "id" });
        if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const result = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(result && "result" in result ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Transaction annulée"));
  }));
}

export const videoId = (file) => `${file.size}-${file.name}`;

export const allMeta = () => run("meta", "readonly", (s) => s.getAll());
export const getMeta = (id) => run("meta", "readonly", (s) => s.get(id));
export const putMeta = (meta) => run("meta", "readwrite", (s) => s.put(meta));
export const getBlob = (id) => run("blobs", "readonly", (s) => s.get(id)).then((r) => r && r.blob);
export const blobKeys = () => run("blobs", "readonly", (s) => s.getAllKeys());
export const putBlob = (id, blob) => run("blobs", "readwrite", (s) => s.put({ id, blob }));
export const getSetting = (key) => run("settings", "readonly", (s) => s.get(key)).then((r) => r && r.value);
export const setSetting = (key, value) => run("settings", "readwrite", (s) => s.put({ key, value }));

export async function removeVideo(id) {
  await run("blobs", "readwrite", (s) => s.delete(id));
  await run("meta", "readwrite", (s) => s.delete(id));
}

// Lit un nom de fichier du type « 2026-10-13 Bachata Inter - vidéo 2 [1234567890123456].mp4 ».
// Tout est facultatif sauf la date ; sans date, le nom du fichier devient le titre.
const STYLE_RE = "Bachata|Kizomba|Salsa";
const LEVEL_RE = "Débutant|Inter|Intermédiaire|Avancé|Stage";
export function parseFileName(name) {
  const base = name.normalize("NFC").replace(/\.[^.]+$/, "").replace(/\s*\[\d+\]\s*$/, "").trim();
  const m = base.match(new RegExp(`^(\\d{4}-\\d{2}-\\d{2})(?:\\s+(${STYLE_RE}))?(?:\\s+(${LEVEL_RE}))?(?:\\s*-\\s*vidéo\\s*(\\d+))?\\s*$`, "i"));
  if (!m) return { title: base || name };
  const cap = (s) => s && s[0].toUpperCase() + s.slice(1).toLowerCase();
  const level = cap(m[3]) === "Intermédiaire" ? "Inter" : cap(m[3]) || "";
  return { title: "", date: m[1], style: cap(m[2]) || "Bachata", level, part: m[4] ? +m[4] : 0 };
}

// Fiche par défaut d'une vidéo importée. Un titre vide est calculé à l'affichage (date et niveau).
export function newMeta(file) {
  const parsed = parseFileName(file.name);
  return {
    id: videoId(file),
    fileName: file.name,
    size: file.size,
    title: parsed.title,
    style: parsed.style || "Bachata",
    level: parsed.level || "",
    date: parsed.date || "",
    part: parsed.part || 0,
    counts: { bpm: 0, offset: 0, confidence: 0, anchors: [] },
    chapters: { done: false },  // détection automatique faite une seule fois
    mirror: null,               // null : choisi selon la vidéo (portrait filmée de face → miroir)
    tags: [],
    status: "a-travailler",
    notes: "",
    marks: [],                  // chapitres : { t, label, auto? }
    thumb: "",
    thumbV: 2,                  // vignette prise au milieu de la vidéo
    duration: 0,
    hasVideo: true,
    addedAt: new Date().toISOString(),
    review: { due: "", interval: 0, count: 0, last: "" },
  };
}
