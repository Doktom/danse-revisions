// État partagé du lecteur : la vidéo affichée, son cours, la boucle, les analyses en cours.

import { saveVideo } from "./model.js";
import { $ } from "./util.js";

export const video = $("#video");
export const ps = {
  current: null,   // fiche de la vidéo affichée
  view: null,      // vue de son cours (titre, vidéos…)
  lastShown: {},   // dernier affichage de la boucle d'affichage (évite de redessiner pour rien)
  pendingSwitch: null, // changement d'angle en cours : instant du moment, vitesse, lecture, boucle à reprendre
};
export const loop = { a: null, b: null, on: false, by8: false, label: "" };
export const running = { tempo: new Set(), chapters: new Set(), angles: new Set() };

export const save = (v = ps.current) => saveVideo(v);
export const pct = (t) => `${(100 * t) / (video.duration || 1)}%`;
