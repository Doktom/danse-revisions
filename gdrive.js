// Accès à Google Drive, directement depuis le navigateur (aucun serveur entre les deux).
// - Connexion : Google Identity Services, jeton d'accès d'une heure, sans code secret.
// - Droits demandés : drive.appdata (dossier caché propre à l'appli : le fichier des fiches)
//   et drive.file (seulement les fichiers créés par l'appli : le dossier « Révisions danse » et ses vidéos).
//   L'appli ne voit rien d'autre du Drive.
// - Vidéos : envoi par morceaux (reprend où il en était si le réseau coupe un morceau), téléchargement avec progression.

import { GOOGLE_CLIENT_ID } from "./config.js";

const SCOPES = ["https://www.googleapis.com/auth/drive.appdata", "https://www.googleapis.com/auth/drive.file"];
const DATA_NAME = "danse-revisions-data.json";
const FOLDER_NAME = "Révisions danse";
const FOLDER_TYPE = "application/vnd.google-apps.folder";

// Essais sur le PC : un faux Drive local (adresse dans localStorage « fakeDrive »), jamais sur le site en ligne.
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const FAKE = LOCAL && localStorage.getItem("fakeDrive");
const API = FAKE || "https://www.googleapis.com";
export const configured = () => !!(GOOGLE_CLIENT_ID || FAKE);

export class AuthError extends Error { constructor(msg = "auth") { super(msg); this.name = "AuthError"; } }

// ---------- Connexion ----------
// Le jeton est gardé une heure dans le stockage de l'appli, pour ne pas redemander à chaque ouverture.
const TOKEN_KEY = "danse-revisions:drive-token", KNOWN_KEY = "danse-revisions:drive-known";
let token = (() => { try { return JSON.parse(localStorage.getItem(TOKEN_KEY)); } catch { return null; } })();
const keep = () => token ? localStorage.setItem(TOKEN_KEY, JSON.stringify(token)) : localStorage.removeItem(TOKEN_KEY);
export const hasToken = () => !!token && token.exp > Date.now() + 60_000;
export const known = () => localStorage.getItem(KNOWN_KEY) === "1"; // déjà autorisé sur cet appareil

let gis;
const loadGis = () => (gis ||= new Promise((ok, ko) => {
  const s = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true });
  s.onload = ok;
  s.onerror = () => { gis = null; ko(new AuthError("Google injoignable (hors ligne ?)")); };
  document.head.append(s);
}));

// À appeler depuis un appui de l'utilisateur : sinon le navigateur bloque la fenêtre de Google.
// Déjà autorisé : la fenêtre s'ouvre et se referme seule, sans rien demander.
export async function signIn() {
  if (FAKE) { token = { value: "faux", exp: Date.now() + 3_600_000 }; keep(); localStorage.setItem(KNOWN_KEY, "1"); return; }
  if (!GOOGLE_CLIENT_ID) throw new AuthError("Connexion Google pas encore réglée");
  await loadGis();
  await new Promise((ok, ko) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES.join(" "),
      callback: (r) => {
        if (r.error) return ko(new AuthError(r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES)) return ko(new AuthError("Accès refusé : cochez les deux autorisations"));
        token = { value: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        keep(); localStorage.setItem(KNOWN_KEY, "1");
        ok();
      },
      error_callback: (e) => ko(new AuthError(e?.type === "popup_closed" ? "Fenêtre Google fermée" : "Connexion Google impossible")),
    });
    client.requestAccessToken({ prompt: known() ? "" : "consent" });
  });
}

export async function signOut() {
  if (token && !FAKE && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token.value, () => {});
  token = null; keep();
  localStorage.removeItem(KNOWN_KEY);
  dataFileId = null;
}

// ---------- Appels ----------

async function call(path, { method = "GET", headers = {}, body, raw = false } = {}) {
  if (!hasToken()) throw new AuthError();
  const res = await fetch(API + path, { method, body, headers: { Authorization: `Bearer ${token.value}`, ...headers } });
  if (res.status === 401) { token = null; keep(); throw new AuthError(); }
  if (!res.ok) throw Object.assign(new Error(`Drive ${res.status}`), { status: res.status, detail: await res.text().catch(() => "") });
  return raw ? res : res.status === 204 ? null : res.json();
}
const q = (s) => encodeURIComponent(s);
const multipart = (meta, content, type) =>
  `--danse\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--danse\r\nContent-Type: ${type}\r\n\r\n${content}\r\n--danse--`;

// ---------- Fiches : un fichier JSON dans le dossier caché de l'appli ----------

let dataFileId = null;
async function findDataFile() {
  if (dataFileId) return dataFileId;
  const r = await call(`/drive/v3/files?spaces=appDataFolder&q=${q(`name='${DATA_NAME}' and trashed=false`)}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=10`);
  return (dataFileId = r.files?.[0]?.id || null);
}
// Deux appareils peuvent synchroniser en même temps : chacun note la version du fichier qu'il a lue,
// et refuse d'écrire si un autre l'a changé entre-temps (il relit, refusionne, puis réessaie).
export class ConflictError extends Error { constructor() { super("conflict"); this.name = "ConflictError"; } }
const versionOf = async (id) => (await call(`/drive/v3/files/${id}?fields=version`)).version;
export async function readData() {
  const id = await findDataFile();
  if (!id) return { data: null, version: null };
  try {
    const version = await versionOf(id);
    const data = await (await call(`/drive/v3/files/${id}?alt=media`, { raw: true })).json();
    return { data, version };
  } catch (err) { if (err.status === 404) { dataFileId = null; return { data: null, version: null }; } throw err; }
}
export async function writeData(obj, expected) {
  const body = JSON.stringify(obj), id = await findDataFile();
  if (id) {
    if (expected !== undefined && (await versionOf(id)) !== expected) throw new ConflictError();
    await call(`/upload/drive/v3/files/${id}?uploadType=media&fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
    return;
  }
  const r = await call(`/upload/drive/v3/files?uploadType=multipart&fields=id`, {
    method: "POST", headers: { "Content-Type": "multipart/related; boundary=danse" },
    body: multipart({ name: DATA_NAME, parents: ["appDataFolder"], mimeType: "application/json" }, body, "application/json"),
  });
  dataFileId = r.id;
}

// ---------- Vidéos : dossier « Révisions danse » créé par l'appli ----------

export async function ensureFolder(knownId) {
  if (knownId) {
    try {
      const f = await call(`/drive/v3/files/${knownId}?fields=id,trashed`);
      if (!f.trashed) return f.id;
    } catch (err) { if (err instanceof AuthError) throw err; }
  }
  const r = await call(`/drive/v3/files?q=${q(`name='${FOLDER_NAME}' and mimeType='${FOLDER_TYPE}' and trashed=false`)}&fields=files(id)&pageSize=10`);
  if (r.files?.[0]) return r.files[0].id;
  const f = await call(`/drive/v3/files?fields=id`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_TYPE }),
  });
  return f.id;
}

const CHUNK = 8 * 1024 * 1024; // multiple de 256 Kio, comme Google le demande

// Envoi par morceaux. `onProgress(fraction)`. Renvoie { id, size }.
export async function uploadVideo(blob, name, folderId, onProgress) {
  const init = await call(`/upload/drive/v3/files?uploadType=resumable&fields=id,size`, {
    method: "POST", raw: true,
    headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": blob.type || "video/mp4", "X-Upload-Content-Length": String(blob.size) },
    body: JSON.stringify({ name, parents: [folderId] }),
  });
  const url = init.headers.get("Location");
  if (!url) throw new Error("Drive : adresse d'envoi absente");
  let start = 0, retries = 0;
  for (;;) {
    const end = Math.min(start + CHUNK, blob.size);
    let res;
    try {
      res = await fetch(url, { method: "PUT", headers: { "Content-Range": `bytes ${start}-${end - 1}/${blob.size}` }, body: blob.slice(start, end) });
    } catch (err) {
      if (++retries > 3) throw err;
      await new Promise((r) => setTimeout(r, 2000 * retries));
      continue; // le même morceau est renvoyé
    }
    if (res.status === 308) {
      const range = res.headers.get("Range");
      start = range ? Number(range.split("-")[1]) + 1 : end;
      retries = 0;
      onProgress?.(start / blob.size);
      continue;
    }
    if (!res.ok) throw Object.assign(new Error(`Drive ${res.status}`), { status: res.status });
    onProgress?.(1);
    const f = await res.json();
    return { id: f.id, size: Number(f.size) || blob.size };
  }
}

// Téléchargement, assemblé par paquets de 16 Mo (le navigateur les range sur le disque : un téléphone tient les grosses vidéos).
export async function downloadVideo(fileId, expected, onProgress) {
  const res = await call(`/drive/v3/files/${fileId}?alt=media`, { raw: true });
  const type = res.headers.get("Content-Type") || "video/mp4";
  const total = expected || Number(res.headers.get("Content-Length")) || 0;
  const reader = res.body.getReader();
  let blob = new Blob([], { type }), parts = [], partSize = 0, got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); partSize += value.length; got += value.length;
    if (partSize >= 16 * 1024 * 1024) { blob = new Blob([blob, ...parts], { type }); parts = []; partSize = 0; }
    onProgress?.(total ? got / total : 0, got);
  }
  return new Blob([blob, ...parts], { type });
}

export async function trash(fileId) {
  try {
    await call(`/drive/v3/files/${fileId}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
  } catch (err) { if (err.status !== 404) throw err; }
}
