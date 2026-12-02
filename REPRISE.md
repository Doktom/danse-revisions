# Reprise

Branche : `main`

## État (2026-12-03)

- Appli complète : bibliothèque, lecteur (barre de défilement, ralenti, miroir, boucle A-B), comptes de 8, repères, notes, fiche, révision espacée, export / import des notes, import d'un dossier entier (PC), appli installable et hors ligne.
- Comptes de 8 : tempo détecté dans le son (`tempo.js`), « 1 » posé à la main ou en tapant les temps, compte affiché sur la vidéo, navigation et boucle de 8 en 8, tempo et calage réglables, plusieurs sections.
- Titres calculés depuis le nom de fichier (« Inter · 13 oct. 2026 · vidéo 2 »).
- Testé dans le navigateur intégré (taille mobile) avec 3 vraies vidéos : tempo détecté 127 / 123 / 104 BPM, pose du « 1 », compte 8 → 1 au changement de bloc, boucle de 8 qui suit « 8 temps ▶ », taper 8 temps à 120 BPM → 119 BPM ; import, fiche, filtres, recherche, export et fusion. Hors ligne vérifié dans Chrome (serveur arrêté), avant l'ajout de `tempo.js`.
- Non vérifié : que la grille tombe juste à l'oreille sur les comptes du prof ; tout sur un vrai téléphone (import depuis OneDrive, ~280 Mo, installation).
- Dépôt public `Doktom/danse-revisions` (topic `perso`), en ligne sur GitHub Pages : https://doktom.github.io/danse-revisions/ (chaque envoi sur `main` met le site à jour ; changer `CACHE` dans `sw.js` pour forcer la mise à jour hors ligne).
- Vérifié en ligne dans Chrome : HTTPS, service worker actif, fichiers en cache, `NOTES-LOCALES.md` non publié (404).

## Vidéos

- Les vidéos de cours sont sur OneDrive, nommées « AAAA-MM-JJ Style [Niveau] [- vidéo n] [id].mp4 ». Elles ne vont jamais dans le dépôt ni en ligne.
- Emplacement, origine et méthode pour récupérer les nouvelles : `NOTES-LOCALES.md` (sur le PC seulement, ignoré par Git).
- 12 vidéos ont un niveau « À préciser » dans l'appli.

## Prochaine étape

- Préciser le niveau des 12 vidéos sans niveau (filtre « À préciser »).
- Essayer sur le téléphone : installer, importer les vidéos depuis OneDrive, réviser un cours.
- Ensuite, selon l'usage : synchro des notes par OneDrive.
