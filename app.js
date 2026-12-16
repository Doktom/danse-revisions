// Point d'entrée : charge les modules, suit l'adresse, démarre.
// Adresses : (vide) cours · #/passes · #/enchainements · #/journal · #/v/<id>?start=…&end=… lecteur · #/p/<id> passe · #/s/<id> enchaînement.
//
// Modules :
// - util.js      outils communs (dates, formats, messages, danses, niveaux)
// - db.js        stockage IndexedDB, lecture des noms de fichiers
// - model.js     cours, vidéos, moments, passes, enchaînements ; reprise des anciennes données ; export / fusion
// - library.js   bibliothèque (danse, niveau, recherche)
// - importer.js  import des vidéos
// - folder.js    dossier synchronisé et sauvegarde automatique des notes
// - data.js      menu ⋯ (export / import des notes)
// - player.js    lecteur (lecture, vitesse, boucles, défilement, raccourcis, notes)
// - pstate.js    état partagé du lecteur
// - marks.js     chapitres et analyse automatique
// - counts.js    comptes de 8
// - review.js    révision du cours
// - edit.js      fiche d'une vidéo
// - angles.js    plusieurs angles d'une même démo (recherche, changement d'angle)
// - sync.js      alignement de deux vidéos par le son
// - passes.js    passes dans le lecteur (onglet Passes, création d'une passe)
// - catalogue.js catalogue des passes et des enchaînements, fiches
// - gdrive.js    accès à Google Drive (connexion, fichier des fiches, envoi / téléchargement des vidéos)
// - cloud.js     synchronisation PC ↔ téléphone par Google Drive
// - config.js    réglages publics (ID client Google)
// - ui.js        thème clair / sombre, menu ⋯

import "./library.js";
import "./importer.js";
import "./data.js";
import "./marks.js";
import "./counts.js";
import "./review.js";
import "./edit.js";
import "./angles.js";
import "./passes.js";
import "./cloud.js";
import "./ui.js";
import { openSheet } from "./catalogue.js";
import { setTab } from "./library.js";
import { track } from "./pstate.js";
import { resumeFolder } from "./folder.js";
import { openPlayer, show } from "./player.js";

function route() {
  const h = location.hash;
  track(h);
  let m;
  if ((m = h.match(/^#\/v\/([^?]+)(?:\?(.*))?$/))) openPlayer(decodeURIComponent(m[1]), Object.fromEntries(new URLSearchParams(m[2] || "")));
  else if ((m = h.match(/^#\/([ps])\/(.+)$/))) openSheet(m[1] === "p" ? "pass" : "seq", decodeURIComponent(m[2]));
  else { setTab(h === "#/passes" ? "passes" : h === "#/enchainements" ? "enchainements" : h === "#/journal" ? "journal" : "cours"); show("library"); }
}
window.addEventListener("hashchange", route);

// Demande dès le démarrage que le navigateur ne purge pas les vidéos et les notes (sinon il peut le faire si l'espace manque).
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
route();
resumeFolder();
