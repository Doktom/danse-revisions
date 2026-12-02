# Révisions danse

Appli web personnelle pour réviser ses cours de danse en vidéo, sur téléphone comme sur PC.

- **Bibliothèque** : vignettes, recherche (titres, notes, repères, étiquettes), filtres par style, niveau et état, filtre « À réviser aujourd'hui ».
- **Lecteur** : barre de défilement (blocs de 8 temps, repères et boucle dessinés dessus), ralenti 0,5× / 0,75×, mode miroir, boucle A-B, sauts de ±1 s et ±5 s, écran maintenu allumé.
- **Comptes de 8** : le tempo est détecté dans le son. On pose le « 1 » d'un geste quand le prof dit « un » (ou on tape chaque temps) : la vidéo est découpée en blocs de 8 temps, le compte en cours s'affiche sur la vidéo, et on navigue ou boucle de 8 en 8. Tempo et calage réglables ; plusieurs sections si le tempo change.
- **Repères** : marquer le début de chaque passe, y revenir d'un geste, boucler une passe (jusqu'au repère suivant).
- **Notes** et **fiche** : titre, style, niveau, date du cours, étiquettes. Un fichier nommé « 2026-10-13 Bachata Inter - vidéo 2 [id].mp4 » remplit date, style et niveau ; le titre affiché est alors calculé (« Inter · 13 oct. 2026 · vidéo 2 »).
- **Import** : « + Vidéos » (sélection multiple) ou, sur PC, menu ⋯ → importer un dossier entier.
- **Révision espacée** : Difficile → demain, Ça va → intervalle doublé, Facile → triplé.
- **Hors ligne** : les vidéos sont copiées dans l'appli (IndexedDB) ; le code est mis en cache par le service worker.
- **Transfert PC ↔ téléphone** : menu ⋯ → exporter / importer les notes (.json). À la fusion, la fiche modifiée le plus récemment l'emporte.

Les vidéos ne sont jamais dans ce dépôt (voir `.gitignore`) ni envoyées en ligne. Une vidéo est reconnue par sa taille et son nom de fichier : garder les mêmes fichiers sur chaque appareil pour retrouver ses notes.

## Lancer en local

Raccourcis clavier dans le lecteur : espace, ← → (±1 s, Maj ±5 s), ↑ ↓ (8 temps), U (« 1 » ici), T (taper les temps), M (miroir), A / B / L (boucle).

Double-clic sur `lancer.cmd` (Node requis), ou `node tools/serve.js` puis http://localhost:8766.

## Fichiers

- `index.html`, `style.css`, `app.js` : l'interface.
- `db.js` : stockage IndexedDB (fiches et vidéos), lecture des noms de fichiers.
- `tempo.js` : détection du tempo et de la grille des temps.
- `sw.js`, `manifest.webmanifest`, `icon-*.png` : appli installable et hors ligne. Changer `CACHE` dans `sw.js` à chaque mise en ligne.
- `tools/serve.js` : serveur local ; `tools/icons.js` : génère les icônes.
