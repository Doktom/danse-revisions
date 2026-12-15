// Point d'entrée : charge les modules, suit l'adresse (#/v/<id> = lecteur), démarre.
//
// Modules :
// - util.js      outils communs (dates, formats, messages, danses, niveaux)
// - db.js        stockage IndexedDB, lecture des noms de fichiers
// - model.js     cours, vidéos, moments, passes, enchaînements ; reprise des anciennes données ; export / fusion
// - library.js   bibliothèque (danse, niveau, recherche)
// - importer.js  import des vidéos
// - folder.js    dossier synchronisé et sauvegarde automatique des notes
// - data.js      menu ⋯ (export / import des notes)
// - player.js    lecteur (lecture, vitesse, miroir, boucles, défilement, raccourcis, notes)
// - pstate.js    état partagé du lecteur
// - marks.js     chapitres et analyse automatique
// - counts.js    comptes de 8
// - review.js    révision du cours
// - edit.js      fiche d'une vidéo
// - angles.js    plusieurs angles d'une même démo (recherche, changement d'angle)
// - sync.js      alignement de deux vidéos par le son

import "./library.js";
import "./importer.js";
import "./data.js";
import "./marks.js";
import "./counts.js";
import "./review.js";
import "./edit.js";
import "./angles.js";
import { resumeFolder } from "./folder.js";
import { openPlayer, show } from "./player.js";

function route() {
  const m = location.hash.match(/^#\/v\/(.+)$/);
  if (m) openPlayer(decodeURIComponent(m[1]));
  else show("library");
}
window.addEventListener("hashchange", route);

// Demande dès le démarrage que le navigateur ne purge pas les vidéos et les notes (sinon il peut le faire si l'espace manque).
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
route();
resumeFolder();
