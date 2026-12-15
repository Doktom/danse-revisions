// Dossier synchronisé (Chrome / Edge sur PC) : l'appli garde l'accès au dossier des vidéos,
// importe les nouvelles en un clic et y sauvegarde automatiquement les notes (fichier JSON, donc sur OneDrive).

import { getSetting, setSetting } from "./db.js";
import { exportPayload, mergeData, onSaved } from "./model.js";
import { importFiles } from "./importer.js";
import { refresh } from "./library.js";
import { $, toast, plural } from "./util.js";

export const canPickFolder = "showDirectoryPicker" in window;
$('[data-action="pick-folder"]').hidden = !canPickFolder;

const NOTES_FILE = "danse-revisions-notes.json";
const RW = { mode: "readwrite" };
let folderDir = null, backupTimer;

async function writableDir(dir, ask) {
  return (await dir.queryPermission(RW)) === "granted" || (ask && (await dir.requestPermission(RW)) === "granted");
}

async function backupNotes(ask = false) {
  if (!folderDir) return false;
  try {
    if (!(await writableDir(folderDir, ask))) return false;
    const fh = await folderDir.getFileHandle(NOTES_FILE, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(exportPayload(), null, 1));
    await w.close();
    return true;
  } catch (err) { console.error(err); return false; }
}

export function scheduleBackup() {
  if (!folderDir) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => backupNotes(), 2000);
}
onSaved(scheduleBackup);

// Relit le fichier de notes du dossier et garde, pour chaque fiche, la plus récente.
async function restoreNotes(dir) {
  try {
    const fh = await dir.getFileHandle(NOTES_FILE);
    return await mergeData(JSON.parse(await (await fh.getFile()).text()));
  } catch (err) {
    if (err.name !== "NotFoundError") console.error(err);
    return 0;
  }
}

function setFolder(dir) {
  folderDir = dir;
  $("#btn-sync").hidden = false;
  $("#btn-sync").title = `Importer les nouvelles vidéos de « ${dir.name} » et sauvegarder les notes`;
}

export async function pickFolder() {
  try {
    const dir = await window.showDirectoryPicker({ id: "videos-danse", mode: "readwrite" });
    await setSetting("folder", dir);
    setFolder(dir);
    syncFolder(dir);
  } catch (err) { if (err.name !== "AbortError") console.error(err); }
}

async function syncFolder(dir) {
  dir ||= await getSetting("folder");
  if (!dir) return pickFolder();
  if (!(await writableDir(dir, true))) { toast("Accès au dossier refusé : les notes ne seront pas sauvegardées dedans."); return; }
  setFolder(dir);
  const restored = await restoreNotes(dir);
  const files = [];
  const walk = async (d) => {
    for await (const e of d.values()) {
      if (e.kind === "directory") await walk(e);
      else if (/\.(mp4|mov|m4v|webm)$/i.test(e.name)) files.push(await e.getFile());
    }
  };
  try { await walk(dir); } catch (err) { console.error(err); toast("Dossier introuvable : choisissez-le à nouveau (menu ⋯)."); return; }
  await importFiles(files, { fromFolder: true });
  const saved = await backupNotes(true);
  if (restored) await refresh();
  toast([restored && `${plural(restored, "fiche reprise", "fiches reprises")} du dossier`, saved && "notes sauvegardées dans le dossier"].filter(Boolean).join(", ") || "Dossier synchronisé.");
}
$("#btn-sync").addEventListener("click", () => syncFolder());

// Au lancement : si l'accès au dossier est encore accordé, on synchronise sans rien demander.
// Sinon (le navigateur redemande l'accès après chaque redémarrage), un seul appui suffit pour tout retrouver.
export function resumeFolder() {
  if (!canPickFolder) return;
  getSetting("folder").then(async (dir) => {
    if (!dir) return;
    setFolder(dir);
    if (await writableDir(dir, false)) { syncFolder(dir); return; }
    const b = $("#folder-reconnect");
    b.textContent = `Reconnecter le dossier « ${dir.name} » : toucher pour retrouver les vidéos et les notes`;
    b.hidden = false;
    b.onclick = async () => { b.hidden = true; await syncFolder(dir); };
  }).catch(() => {});
}
