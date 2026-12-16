// Synchronisation par Google Drive : les mêmes fiches et les mêmes vidéos sur le PC et le téléphone.
// - Fiches : relues à l'ouverture (et en revenant sur l'appli), envoyées quelques secondes après chaque modification.
//   Fusion fiche par fiche (la plus récente l'emporte), suppressions comprises.
// - Vidéos : chaque vidéo présente sur cet appareil et pas encore dans Drive y est envoyée ;
//   une vidéo seulement dans Drive est téléchargée à sa première ouverture (ou toutes d'un coup, menu ⋯), puis gardée ici.

import * as drive from "./gdrive.js";
import { state, load, onSaved, exportPayload, mergeData, saveVideo, setCloud, markTrashed } from "./model.js";
import { getBlob, putBlob, putMeta, blobKeys } from "./db.js";
import { refresh } from "./library.js";
import { $, toast, plural } from "./util.js";

const banner = $("#cloud-banner");
let running = null, again = false, pushTimer, quiet = 0, lastError = "";
const status = { at: localStorage.getItem("danse-revisions:synced-at") || "", upload: null, download: null };

export const cloudOn = () => drive.configured() && (drive.hasToken() || drive.known());

// ---------- Synchronisation ----------

export function syncNow({ interactive = false } = {}) {
  if (running) { again = true; return running; }
  running = (async () => {
    await null; // sinon, un arrêt immédiat finirait avant que `running` soit posé, et la synchro paraîtrait en cours pour toujours
    try {
      if (!drive.hasToken()) {
        if (!interactive) { renderStatus(); return; }
        await drive.signIn();
      }
      lastError = "";
      renderStatus();
      do {
        again = false;
        await pullPush();
        await uploadVideos();
        await trashDeleted();
      } while (again && drive.hasToken());
      lastError = "";
      status.at = new Date().toISOString();
      localStorage.setItem("danse-revisions:synced-at", status.at);
    } catch (err) {
      console.warn("Synchronisation", err);
      lastError = err instanceof drive.AuthError ? (err.message === "auth" ? "" : err.message) : "Synchronisation impossible (réseau ?)";
      if (interactive && lastError) toast(lastError);
    } finally {
      running = null;
      renderStatus();
    }
  })();
  return running;
}

// Relit les fiches de Drive, les fusionne ici, puis renvoie l'ensemble.
async function pullPush() {
  const folderId = await drive.ensureFolder(state.cloud.folderId);
  if (folderId !== state.cloud.folderId) await setCloud({ folderId });
  for (let attempt = 0; ; attempt++) {
    const { data: remote, version } = await drive.readData();
    if (remote) {
      quiet++;
      try {
        const updated = await mergeData(remote);
        if (updated) { await refresh(); window.dispatchEvent(new CustomEvent("cloud-updated")); }
      } finally { quiet--; }
    }
    try { await drive.writeData(exportPayload(), version ?? undefined); return; }
    catch (err) { if (!(err instanceof drive.ConflictError) || attempt >= 4) throw err; } // un autre appareil vient d'écrire : on recommence
  }
}

// Envoie les vidéos de cet appareil qui ne sont pas encore dans Drive.
async function uploadVideos() {
  const stored = new Set(await blobKeys());
  const todo = state.videos.filter((v) => !v.drive?.id && stored.has(v.id));
  for (const [i, v] of todo.entries()) {
    const blob = await getBlob(v.id);
    if (!blob) continue;
    status.upload = { i: i + 1, n: todo.length, name: v.title || v.fileName, p: 0 };
    renderStatus();
    const f = await drive.uploadVideo(blob, v.fileName, state.cloud.folderId, (p) => { status.upload.p = p; renderStatus(); });
    const cur = state.videos.find((x) => x.id === v.id);
    if (!cur) { await drive.trash(f.id); continue; } // supprimée pendant l'envoi
    cur.drive = { id: f.id, size: f.size };
    quiet++;
    try { await saveVideo(cur); } finally { quiet--; }
    again = true; // les fiches mises à jour (identifiant Drive) partent au tour suivant
  }
  status.upload = null;
}

// Vidéos supprimées (ici ou sur l'autre appareil) : leur fichier va dans la corbeille de Drive (récupérable 30 jours).
async function trashDeleted() {
  for (const t of state.deleted.filter((t) => t.driveId && !t.trashed)) {
    if (state.videos.some((v) => v.drive?.id === t.driveId)) { await markTrashed(t); continue; }
    await drive.trash(t.driveId);
    await markTrashed(t);
  }
}

// Envoi automatique quelques secondes après la dernière modification.
onSaved(() => {
  if (quiet || !drive.hasToken()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(), 4000);
});

// ---------- Vidéos à télécharger ----------

const downloading = new Map();

// Fichier de la vidéo sur cet appareil, ou téléchargé depuis Drive (puis gardé ici). `onProgress(fraction)`.
export async function videoBlob(v, onProgress) {
  const blob = await getBlob(v.id);
  if (blob || !v.drive?.id) return blob;
  if (!downloading.has(v.id)) downloading.set(v.id, (async () => {
    try {
      if (!drive.hasToken()) await drive.signIn();
      const b = await drive.downloadVideo(v.drive.id, v.drive.size, (p) => { status.download = { name: v.title || v.fileName, p }; renderStatus(); onProgress?.(p); });
      await putBlob(v.id, b);
      const cur = state.videos.find((x) => x.id === v.id) || v;
      cur.hasVideo = true;
      await putMeta(cur); // sans changer la date de modification : seul cet appareil est concerné
      return b;
    } finally {
      downloading.delete(v.id);
      status.download = null;
      renderStatus();
    }
  })());
  return downloading.get(v.id);
}

async function downloadAll() {
  const stored = new Set(await blobKeys());
  const todo = state.videos.filter((v) => v.drive?.id && !stored.has(v.id));
  if (!todo.length) { toast("Toutes les vidéos sont déjà sur cet appareil."); return; }
  const mo = Math.round(todo.reduce((s, v) => s + (v.drive.size || 0), 0) / 1e6);
  if (!confirm(`Télécharger ${plural(todo.length, "vidéo")} (${mo} Mo) sur cet appareil ? De préférence en Wi-Fi.`)) return;
  let failed = 0;
  for (const [i, v] of todo.entries()) {
    try { await videoBlob(v, (p) => { banner.hidden = false; banner.textContent = `Téléchargement ${i + 1}/${todo.length} · ${Math.round(p * 100)} % · ${v.title || v.fileName}`; }); }
    catch (err) { console.warn(err); failed++; if (err instanceof drive.AuthError) break; }
  }
  toast(failed ? `${failed} vidéo(s) non téléchargée(s) : réessayez.` : "Vidéos téléchargées : elles se lisent maintenant hors ligne.");
  renderStatus();
  await refresh();
}

// ---------- Affichage ----------

function ago(iso) {
  if (!iso) return "jamais";
  const s = (Date.now() - new Date(iso)) / 1000;
  return s < 60 ? "à l'instant" : s < 3600 ? `il y a ${Math.round(s / 60)} min` : new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function renderStatus() {
  const box = $("#cloud-menu");
  const on = drive.hasToken(), knownHere = drive.known();
  // Bandeau : progression des envois / téléchargements, ou rappel de connexion.
  const up = status.upload, down = status.download;
  if (up) { banner.hidden = false; banner.disabled = true; banner.textContent = `Envoi vers Google Drive ${up.i}/${up.n} · ${Math.round(up.p * 100)} % · ${up.name}`; }
  else if (down) { banner.hidden = false; banner.disabled = true; banner.textContent = `Téléchargement depuis Google Drive · ${Math.round(down.p * 100)} % · ${down.name}`; }
  else if (drive.configured() && knownHere && !on) { banner.hidden = false; banner.disabled = false; banner.textContent = "Google Drive : touchez ici pour synchroniser"; }
  else banner.hidden = true;
  if (!box) return;
  box.hidden = !drive.configured();
  $("#cloud-info").textContent = !on && !knownHere ? "Synchronisation PC ↔ téléphone : vos fiches et vos vidéos, dans votre Google Drive (privé)."
    : `${on ? "Connecté" : "À reconnecter"} · dernière synchronisation ${ago(status.at)}${running ? " · en cours…" : ""}${lastError ? ` · ${lastError}` : ""}`;
  $('[data-action="cloud-connect"]').hidden = on;
  $('[data-action="cloud-connect"]').textContent = knownHere ? "Reconnecter Google Drive" : "Connecter Google Drive";
  for (const a of ["cloud-sync", "cloud-download", "cloud-disconnect"]) $(`[data-action="${a}"]`).hidden = !on;
}

banner.addEventListener("click", () => { if (!banner.disabled) syncNow({ interactive: true }); });
$("#menu").addEventListener("click", async (e) => {
  const a = e.target.dataset.action;
  if (a === "cloud-connect" || a === "cloud-sync") { renderStatus(); await syncNow({ interactive: true }); if (!lastError) toast("Synchronisé avec Google Drive."); }
  if (a === "cloud-download") { $("#menu").hidden = true; await downloadAll(); }
  if (a === "cloud-disconnect" && confirm("Déconnecter Google Drive sur cet appareil ? Les fiches et vidéos déjà ici restent ; rien n'est effacé dans Drive.")) {
    await drive.signOut(); renderStatus();
  }
});
$("#btn-menu").addEventListener("click", renderStatus);

// Au démarrage et en revenant sur l'appli : relecture des fiches (le téléphone voit ce qui a été fait sur le PC).
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && drive.hasToken()) syncNow(); });
setInterval(() => { if (document.visibilityState === "visible" && drive.hasToken() && !running) syncNow(); }, 120_000);
setInterval(() => { if (!$("#menu").hidden) renderStatus(); }, 30_000);
renderStatus();
load().then(() => syncNow());
