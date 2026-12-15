// Import des vidéos : copie dans l'appli, vignette, durée, rattachement au cours et à un moment.

import { getMeta, putBlob, blobKeys, newVideo, videoId, parseFileName } from "./db.js";
import { attachVideo, saveVideo, state } from "./model.js";
import { refresh } from "./library.js";
import { $, plural } from "./util.js";

const isVideoFile = (f) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name);

$("#btn-import").addEventListener("click", () => $("#file-input").click());
$("#file-input").addEventListener("change", (e) => { importFiles([...e.target.files]); e.target.value = ""; });
$("#folder-input").addEventListener("change", (e) => { importFiles([...e.target.files]); e.target.value = ""; });

export async function importFiles(all) {
  const files = all.filter(isVideoFile);
  $("#menu").hidden = true;
  const banner = $("#import-progress");
  banner.hidden = false;
  let added = 0, skipped = 0, failed = 0;
  const stored = new Set(await blobKeys());
  for (const [i, file] of files.entries()) {
    banner.textContent = `Import ${i + 1}/${files.length} : ${file.name}…`;
    try {
      const id = videoId(file);
      const existing = state.videos.find((v) => v.id === id) || (await getMeta(id));
      // Déjà là seulement si le fichier est bien stocké : si le navigateur l'a effacé, on le remet (notes conservées).
      if (existing && existing.hasVideo && stored.has(id)) { skipped++; continue; }
      await putBlob(id, file);
      const { thumb, duration } = await snapshot(file);
      const v = existing ? { ...existing, hasVideo: true } : newVideo(file);
      if (thumb) { v.thumb = thumb; v.thumbV = 2; }
      v.duration ||= duration;
      const p = parseFileName(file.name);
      // Une vidéo sans danse dans son nom va dans la danse affichée.
      const dance = /bachata|salsa|kizomba/i.test(file.name) ? p.dance : state.dance;
      await attachVideo(v, { dance, date: p.date, level: p.level, title: p.date ? "" : p.title });
      await saveVideo(v);
      added++;
    } catch (err) {
      console.error(err);
      failed++;
    }
  }
  banner.textContent = !files.length ? "Aucune vidéo trouvée." : !added && !failed ? "Rien de nouveau : toutes les vidéos sont déjà là." :
    [`${plural(added, "vidéo ajoutée", "vidéos ajoutées")}`,
      skipped && plural(skipped, "déjà présente", "déjà présentes"),
      failed && `${failed} en échec (espace plein ?)`].filter(Boolean).join(", ") + ".";
  setTimeout(() => (banner.hidden = true), 5000);
  if (navigator.storage?.persist) navigator.storage.persist();
  await refresh();
}

// Vignette (au milieu de la vidéo : le début montre souvent le parquet) et durée.
export function snapshot(blob, at = 0.5) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(blob);
    let duration = 0;
    const done = (thumb = "") => { clearTimeout(timer); v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); resolve({ thumb, duration }); };
    const timer = setTimeout(() => done(), 8000);
    v.muted = true; v.playsInline = true; v.preload = "auto";
    v.onloadedmetadata = () => { duration = v.duration || 0; v.currentTime = duration * at; };
    v.onseeked = () => done(frame(v));
    v.onerror = () => done();
    v.src = url;
  });
}

export function frame(v) {
  try {
    if (!v.videoWidth) return "";
    const w = 240, h = Math.round((w * v.videoHeight) / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(v, 0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.7);
  } catch { return ""; }
}
