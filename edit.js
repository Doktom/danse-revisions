// Fiche d'une vidéo : titre, danse, niveau, date (qui décident de son cours), étiquettes ; suppression.

import { courseOf, moveVideo, deleteVideo } from "./model.js";
import { ps, save } from "./pstate.js";
import { openPlayer } from "./player.js";
import { $, DANCES, LEVELS } from "./util.js";

const dlg = $("#edit"), form = $("#edit-form");
form.elements.dance.innerHTML = DANCES.map((d) => `<option value="${d.id}">${d.name}</option>`).join("");
form.elements.level.innerHTML = `<option value="">À préciser</option>` + LEVELS.map((l) => `<option>${l}</option>`).join("");

$("#btn-edit").addEventListener("click", () => {
  const f = form.elements, v = ps.current, c = courseOf(v);
  f.title.value = v.title || "";
  f.dance.value = c?.dance || "bachata";
  f.level.value = c?.level || "";
  f.date.value = c?.date || "";
  f.tags.value = (v.tags || []).join(", ");
  $("#edit-file").textContent = v.fileName;
  dlg.returnValue = "";
  dlg.showModal();
});

dlg.addEventListener("close", async () => {
  if (dlg.returnValue !== "save") return;
  const f = form.elements, v = ps.current;
  v.title = f.title.value.trim();
  v.tags = f.tags.value.split(",").map((t) => t.trim()).filter(Boolean);
  await save(v);
  await moveVideo(v, { dance: f.dance.value, date: f.date.value, level: f.level.value });
  openPlayer(v.id); // le cours de la vidéo a pu changer (danse, date, niveau)
});

$("#btn-delete").addEventListener("click", async () => {
  if (!confirm(`Retirer cette vidéo de l'appli ? Le fichier d'origine n'est pas touché, mais ses chapitres et notes sont perdus. Elle ne reviendra pas à la synchronisation du dossier (pour la remettre : « + Vidéos » et choisir le fichier).`)) return;
  await deleteVideo(ps.current);
  dlg.close("deleted");
  location.hash = "";
});
