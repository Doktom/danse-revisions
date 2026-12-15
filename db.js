// Stockage local (IndexedDB).
// - "meta"      : les vidéos (fiche de chaque fichier : notes, chapitres, comptes, miroir…)
// - "blobs"     : les fichiers vidéo eux-mêmes
// - "settings"  : réglages (dossier synchronisé, danse choisie…)
// - "courses"   : les cours (danse, date, niveau, état, révision)
// - "moments"   : une démo filmée par une ou plusieurs vidéos (angles), avec le décalage de chacune
// - "passes"    : le catalogue de passes
// - "sequences" : les enchaînements (suites de passes)
// Une vidéo est identifiée par sa taille et son nom, pour retrouver ses notes sur un autre appareil.

import { danceId } from "./util.js";

const DB_NAME = "danse-revisions";
export const STORES = ["meta", "courses", "moments", "passes", "sequences"]; // fiches synchronisées (export, dossier)
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 3);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs", { keyPath: "id" });
        if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error("Base bloquée : fermez les autres onglets de l'appli."));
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

// Accès générique aux fiches
export const getAll = (store) => run(store, "readonly", (s) => s.getAll());
export const getOne = (store, id) => run(store, "readonly", (s) => s.get(id));
export const putOne = (store, obj) => run(store, "readwrite", (s) => s.put(obj));
export const delOne = (store, id) => run(store, "readwrite", (s) => s.delete(id));

export const videoId = (file) => `${file.size}-${file.name}`;

export const allMeta = () => getAll("meta");
export const getMeta = (id) => getOne("meta", id);
export const putMeta = (meta) => putOne("meta", meta);
export const getBlob = (id) => run("blobs", "readonly", (s) => s.get(id)).then((r) => r && r.blob);
export const blobKeys = () => run("blobs", "readonly", (s) => s.getAllKeys());
export const putBlob = (id, blob) => run("blobs", "readwrite", (s) => s.put({ id, blob }));
export const delBlob = (id) => delOne("blobs", id);
export const getSetting = (key) => run("settings", "readonly", (s) => s.get(key)).then((r) => r && r.value);
export const setSetting = (key, value) => run("settings", "readwrite", (s) => s.put({ key, value }));

// Lit un nom de fichier du type « 2026-10-13 Bachata Inter - vidéo 2 [1234567890123456].mp4 ».
// Tout est facultatif sauf la date ; sans date, le nom du fichier devient le titre.
const STYLE_RE = "Bachata|Kizomba|Salsa";
const LEVEL_RE = "Débutant|Inter|Intermédiaire|Avancé|Stage";
export function parseFileName(name) {
  // « (1) » ajouté par le téléphone quand un fichier du même nom existe déjà au téléchargement : ignoré.
  const base = name.normalize("NFC").replace(/\.[^.]+$/, "").replace(/\s*\(\d+\)\s*$/, "").replace(/\s*\[\d+\]\s*$/, "").replace(/\s*\(\d+\)\s*$/, "").trim();
  const m = base.match(new RegExp(`^(\\d{4}-\\d{2}-\\d{2})(?:\\s+(${STYLE_RE}))?(?:\\s+(${LEVEL_RE}))?(?:\\s*-\\s*vidéo\\s*(\\d+))?\\s*$`, "i"));
  if (!m) return { title: base || name, dance: danceId(base.match(new RegExp(STYLE_RE, "i"))?.[0]), date: "", level: "", part: 0 };
  const cap = (s) => s && s[0].toUpperCase() + s.slice(1).toLowerCase();
  const level = cap(m[3]) === "Intermédiaire" ? "Inter" : cap(m[3]) || "";
  return { title: "", date: m[1], dance: danceId(m[2]), level, part: m[4] ? +m[4] : 0 };
}

// Fiche par défaut d'une vidéo importée. Le cours (danse, date, niveau) et le moment sont rattachés par model.js.
export function newVideo(file) {
  const parsed = parseFileName(file.name);
  return {
    id: videoId(file),
    owner: "me",
    fileName: file.name,
    size: file.size,
    title: parsed.title,
    courseId: "",
    momentId: "",
    part: parsed.part || 0,
    counts: { bpm: 0, offset: 0, confidence: 0, anchors: [] },
    chapters: { done: false },  // détection automatique faite une seule fois
    mirror: null,               // null : choisi selon la vidéo (portrait filmée de face → miroir)
    tags: [],
    notes: "",
    marks: [],                  // chapitres : { t, label, auto? }
    thumb: "",
    thumbV: 2,                  // vignette prise au milieu de la vidéo
    duration: 0,
    hasVideo: true,
    addedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
