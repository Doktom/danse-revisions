# Reprise

Branche : `main`

## État (2026-12-09)

- Refonte faite (lots 1, 2, 3 et 5), envoyée sur `main` et en ligne le 2026-12-09 :
  - Bibliothèque regroupée par cours (date + niveau), par mois, onglets de niveau, carte « À réviser aujourd'hui ».
  - Lecteur : vidéo et barre (lecture, vitesse, miroir, boucle) fixées en haut, double appui ±5 s, vidéos du cours d'un geste, onglets Chapitres / Comptes / Notes / Révision.
  - Chapitres automatiques (`chapters.js`) : coupures de montage + reprises après une pause de musique.
  - Niveau, état et révision espacée réglés pour tout le cours (onglet Révision) : c'est là qu'on règle les cours « À préciser ».
  - Miroir retenu par vidéo (par défaut : portrait → miroir, paysage → normal). Vignettes prises au milieu de la vidéo (refaites à la première ouverture). Comptes : vocabulaire simplifié, réglage fin replié.
  - Dossier synchronisé sur PC (Chrome / Edge) : menu ⋯ → choisir le dossier, puis « ⟳ Dossier ».
  - Base IndexedDB passée en version 2 (nouveau magasin `settings`) ; les anciennes fiches sont reprises telles quelles.
- Testé dans le navigateur intégré (taille mobile) avec 13 vraies vidéos : regroupement (9 cours), onglets, recherche, chapitre trouvé à 0:57 sur le 11 sept. vidéo 1, boucle du chapitre, double appui, vitesse, niveau du cours appliqué aux 2 vidéos, révision, comptes, notes.
- Détection des coupures sur 9 vidéos : 11 sept. v1 → 0:57, 11 sept. v2 → 1:11, 22 sept. Inter → 0:59, les autres sans coupure. Les pauses de musique n'ont rien donné sur ces vidéos (la musique continue pendant les pauses) : à surveiller.
- Non vérifié : « ⟳ Dossier » (pas de sélecteur de dossier dans le navigateur intégré) ; certaines vidéos (29 sept. v1 en 1080p) ne se décodent pas dans le navigateur intégré, l'appli continue sans chapitres ni tempo ; tout sur un vrai téléphone.
- Dépôt public `Doktom/danse-revisions` (topic `perso`), en ligne sur GitHub Pages : https://doktom.github.io/danse-revisions/ (chaque envoi sur `main` met le site à jour ; changer `CACHE` dans `sw.js` pour forcer la mise à jour hors ligne, actuellement `v3`).

## Vidéos

- Les vidéos de cours sont sur OneDrive, nommées « AAAA-MM-JJ Style [Niveau] [- vidéo n] [id].mp4 ». Elles ne vont jamais dans le dépôt ni en ligne.
- Emplacement, origine et méthode pour récupérer les nouvelles : `NOTES-LOCALES.md` (sur le PC seulement, ignoré par Git).
- 23 vidéos (12 cours, du 11 sept. au 8 déc.). 3 vidéos WhatsApp « Avancé » (1er et 8 déc.) renommées le 2026-12-08.
- Les 12 vidéos Facebook sans niveau sont probablement l'autre cours de la soirée : à régler dans l'onglet Révision de chaque cours.

## Prochaine étape

- Essayer sur le téléphone et sur PC (Chrome) : importer, vérifier les chapitres, « ⟳ Dossier ».
- Préciser le niveau des cours « À préciser ».
- Ensuite : mode entraînement (lot 4 : chapitre en boucle 0,5× → 0,75× → 1×), synchro des notes par OneDrive.
