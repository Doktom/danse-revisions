# Révisions danse

Appli web personnelle pour réviser ses cours de danse en vidéo, sur téléphone comme sur PC.

- **Trois danses** : sélecteur Bachata / Salsa / Kizomba en haut de la bibliothèque, retenu d'une visite à l'autre. La danse vient du nom du fichier (sinon, la danse affichée à l'import) et se change dans la fiche de la vidéo.
- **Bibliothèque par cours** : les vidéos d'une même danse, d'une même date et d'un même niveau forment un cours (« Mar. 1 déc. · Avancé · 3 vidéos »). Cours classés par mois, onglets par niveau (Tous, Inter, Avancé, À préciser), recherche (cours, chapitres, notes, étiquettes), carte « À réviser aujourd'hui ».
- **Lecteur** : la vidéo et ses commandes restent en haut quand on fait défiler. Un appui sur la vidéo = lecture / pause, double appui à gauche / à droite = −5 s / +5 s. Une barre : lecture, vitesse (1× → 0,75× → 0,5×), boucle du chapitre en cours. Sur grand écran, la vidéo est à gauche et les outils (chapitres, comptes, passes, notes, révision) à droite. Les vidéos du cours sont accessibles d'un geste (Vidéo 1, Vidéo 2…). Écran maintenu allumé.
- **Plusieurs angles** : quand plusieurs téléphones filment la même démo, l'appli le reconnaît à la musique (vidéos d'un même cours) et relie les vidéos en un seul « moment ». La barre 🎥 sous la vidéo passe d'un angle à l'autre au même instant, en gardant la vitesse, la lecture et la boucle. La grille des comptes est commune aux angles. Onglet « Angles » : relier ou délier à la main, régler le décalage (±0,1 s), chercher à nouveau.
- **Thème clair ou sombre** : bouton soleil / lune en haut (automatique → clair → sombre), retenu sur l'appareil. Mise en page adaptée du téléphone au grand écran.
- **Chapitres automatiques** : à la première ouverture, l'appli repère les coupures de montage (image) et les reprises après une pause de musique (son), et découpe la vidéo en « Partie 1 », « Partie 2 »… À renommer d'un appui ; chaque chapitre se boucle. On peut en ajouter, en supprimer, relancer la détection.
- **Comptes de 8** : le tempo est détecté dans le son. On pose le « 1 » quand le prof dit « un » (ou on tape chaque temps) : la vidéo est découpée en blocs de 8 temps, le compte s'affiche sur la vidéo, on navigue ou boucle de 8 en 8. « Ajuster la grille » : tempo, temps qui tombent trop tôt / trop tard, changements de tempo.
- **Notes** par vidéo et **fiche** (titre, style, niveau, date, étiquettes). Un fichier nommé « 2026-10-13 Bachata Inter - vidéo 2 [id].mp4 » remplit date, style, niveau et numéro.
- **Révision du cours** : niveau du cours (s'applique à toutes ses vidéos), état (À travailler, En cours, Acquise), révision espacée (Difficile → demain, Ça va → intervalle doublé, Facile → triplé).
- **Journal** (rubrique à côté de Cours, Passes, Enchaînements) : les cours rangés par ancienneté de la dernière révision (Jamais révisés, Plus d'un mois, 2 à 4 semaines, 1 à 2 semaines, Cette semaine), avec le nombre de jours depuis la dernière fois, le nombre de révisions et l'état. En haut : révisés cette semaine, jamais révisés, plus ancienne révision, et les jours de révision des 8 dernières semaines. Un appui ouvre le cours sur son onglet Révision.
- **Import** : « + Vidéos » (sélection multiple), menu ⋯ → importer un dossier entier, ou sur PC avec Chrome / Edge : menu ⋯ → choisir le dossier de vidéos, puis bouton « ⟳ Dossier » pour importer les nouvelles en un clic.
- **Hors ligne** : les vidéos sont copiées dans l'appli (IndexedDB) ; le code est mis en cache par le service worker.
- **Transfert PC ↔ téléphone** : menu ⋯ → exporter / importer les notes (.json). À la fusion, la fiche modifiée le plus récemment l'emporte.

Les vidéos ne sont jamais dans ce dépôt (voir `.gitignore`) ni envoyées en ligne. Une vidéo est reconnue par sa taille et son nom de fichier : garder les mêmes fichiers sur chaque appareil pour retrouver ses notes, et renommer un fichier **avant** de l'importer.

## Lancer en local

Double-clic sur `lancer.cmd` (Node requis), ou `node tools/serve.js` puis http://localhost:8766.

Raccourcis clavier dans le lecteur : espace, ← → (±1 s, Maj ±5 s), ↑ ↓ (8 temps), V (vitesse), L (boucle du chapitre), C (chapitre ici), U (« 1 » ici), T (taper les temps), A / B (boucle libre).

## Fichiers

- `SPEC.md` : cahier des charges (catalogue de passes, multi-angle, mise en ligne, étapes).
- `index.html`, `style.css` : la page.
- `app.js` : point d'entrée (adresse, démarrage) ; liste des modules en tête du fichier.
- `util.js` : outils communs (dates, formats, danses, niveaux, messages).
- `db.js` : stockage IndexedDB (vidéos, fichiers, réglages, cours, moments, passes, enchaînements), lecture des noms de fichiers.
- `model.js` : cours, vidéos, moments, passes, enchaînements ; reprise des anciennes données ; export et fusion.
- `library.js`, `importer.js`, `folder.js`, `data.js` : bibliothèque, import des vidéos, dossier synchronisé, menu ⋯.
- `player.js`, `pstate.js`, `marks.js`, `counts.js`, `review.js`, `edit.js` : lecteur, chapitres et analyse, comptes de 8, révision, fiche.
- `journal.js` : rubrique Journal (ce qui n'a pas été révisé depuis longtemps).
- `angles.js`, `sync.js` : plusieurs angles d'une même démo ; alignement de deux vidéos par le son (seuils réglés sur de vraies vidéos de cours).
- `passes.js` : passes dans le lecteur (onglet Passes, création d'une passe réglée par phrases de 8).
- `catalogue.js` : catalogue des passes et des enchaînements, fiches, lecture d'un enchaînement à la suite.
- `gdrive.js` : accès à Google Drive depuis le navigateur (connexion, fichier des fiches dans le dossier caché de l'appli, envoi et téléchargement des vidéos).
- `cloud.js` : synchronisation PC ↔ téléphone par Google Drive (fusion des fiches, suppressions, vidéos à envoyer ou à télécharger, menu et bandeau).
- `config.js` : réglages publics (ID client Google ; jamais de code secret).
- `ui.js` : thème clair / sombre (automatique, clair, sombre) et menu ⋯.
- `tempo.js` : détection du tempo et de la grille des temps, volume sonore, enveloppe d'attaque du son.
- `chapters.js` : chapitres automatiques (coupures de montage, pauses de musique).
- `sw.js`, `manifest.webmanifest`, `icon-*.png` : appli installable et hors ligne. Changer `CACHE` dans `sw.js` à chaque mise en ligne.
- `tools/serve.js` : serveur local ; `tools/icons.js` : génère les icônes.
