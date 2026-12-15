// État partagé du lecteur : la vidéo affichée, son cours, la boucle, les analyses en cours.

import { saveVideo } from "./model.js";
import { $ } from "./util.js";

export const video = $("#video");
export const ps = {
  current: null,   // fiche de la vidéo affichée
  view: null,      // vue de son cours (titre, vidéos…)
  lastShown: {},   // dernier affichage de la boucle d'affichage (évite de redessiner pour rien)
  pendingSwitch: null, // changement d'angle en cours : instant du moment, vitesse, lecture, boucle à reprendre
  playlist: null,  // passes jouées à la suite : { title, items: [{ videoId, start, end, label }], i }
};
export const loop = { a: null, b: null, on: false, by8: false, label: "" };
export const running = { tempo: new Set(), chapters: new Set(), angles: new Set() };

// Historique de navigation de l'appli, pour les boutons ‹ : bibliothèque → fiche → lecteur…
// Changer d'angle ou de passe dans le lecteur, ou d'onglet dans la bibliothèque, remplace l'étape au lieu d'en ajouter une.
const stack = [];
const kind = (h) => (h.startsWith("#/v/") ? "player" : /^#\/[ps]\//.test(h) ? "sheet" : "list");
export function track(h) {
  if (kind(h) === "list") { stack.length = 0; stack.push(h); return; }
  if (stack.length > 1 && stack[stack.length - 2] === h) { stack.pop(); return; }
  const top = stack[stack.length - 1];
  if (top === h || (top && kind(top) === "player" && kind(h) === "player")) stack[stack.length - 1] = h;
  else stack.push(h);
}
export const backHash = (fallback = "") => (stack.length > 1 ? stack[stack.length - 2] : fallback);

export const save = (v = ps.current) => saveVideo(v);
export const pct = (t) => `${(100 * t) / (video.duration || 1)}%`;
