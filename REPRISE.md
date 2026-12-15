# Reprise

Branche : `feat/multi-angle` (partie de `feat/fondations` ; ni l'une ni l'autre n'est fusionnée dans `main`)

## Cap

Le cahier des charges est dans `SPEC.md` : catalogue de passes et enchaînements, multi-angle synchronisé par la musique, bachata / salsa / kizomba. Version 1 pour moi seul ; le partage avec d'autres élèves viendra plus tard. Choix du 2026-12-15 pour l'étape 2 : les vidéos restent dans OneDrive (privé, compte Microsoft) et l'appli les lit de là ; les fiches dans un fichier JSON du dossier de l'appli sur OneDrive. Cloudflare R2 + Supabase seulement plus tard, pour le partage.

## État (2026-12-15)

- `main` en ligne (GitHub Pages) : sauvegarde fiable des notes, bibliothèque persistante (reconnexion du dossier au lancement, badge « Vidéo absente »).
- **Étape 1 (Fondations) faite sur `feat/fondations`** :
  - `app.js` découpé en modules (liste en tête de `app.js` et dans le README).
  - Base IndexedDB en version 3 : nouveaux magasins `courses`, `moments`, `passes`, `sequences`. Les vidéos restent dans `meta`, avec `courseId` et `momentId`.
  - Reprise automatique des anciennes données : les cours sont créés à partir de la danse, de la date et du niveau des vidéos (état : le moins avancé ; révision : la plus récente). Les anciens champs restent sur les vidéos, rien n'est effacé.
  - Sélecteur de danse (Bachata / Salsa / Kizomba) en haut de la bibliothèque, retenu d'une visite à l'autre. La fiche d'une vidéo (✎) change sa danse, sa date ou son niveau, donc son cours.
  - Export des notes en version 2 (toutes les fiches) ; les anciens exports (version 1) sont toujours acceptés.
  - Cache du service worker : `v7` (liste des fichiers mise à jour).
- Testé dans le navigateur intégré avec d'anciennes données fabriquées (base v2, 5 vidéos dont une vraie petite vidéo) : reprise en cours, sélecteur, lecteur, chapitres, notes écrites à la fermeture, révision, « 1 » des comptes, déplacement d'une vidéo entre danses, suppression, export / fusion v2 et v1.
- **Étape 3 (Multi-angle) faite sur `feat/multi-angle`** (avant l'étape 2) :
  - `sync.js` : alignement de deux vidéos par le son (enveloppe d'attaque de `tempo.js`, corrélation sur tous les décalages, affinage à ~10 ms).
  - Seuils réglés sur les 22 vraies vidéos lisibles (231 paires) : aucune n'a été filmée en même temps, aucune fausse détection. Piège trouvé : des cours différents se ressemblent sur ~10 s (même musique) ; on exige donc une partie commune d'au moins 40 % de la vidéo la plus courte. Seconds angles fabriqués (filtre, écho, bruit) : retrouvés à 10 ms près tant que le son reste correct.
  - Recherche automatique à l'ouverture d'une vidéo, une fois par paire de vidéos du même cours ; reliées en un moment si elles correspondent. Barre 🎥 sous la vidéo : changement d'angle au même instant (vitesse, lecture et boucle gardées). Grille des comptes commune aux angles. Onglet « Angles » : relier / délier, décalage ±0,1 s, chercher à nouveau. Badge « 🎥 2 angles » dans la bibliothèque.
  - Testé de bout en bout avec un vrai second angle (extrait réenregistré d'une vidéo du 10 nov., 10 s plus tard) : relié tout seul (9,994 s), changement d'angle juste, « 1 » partagé, boucle suivie.
  - 2026-09-29 vidéo 1 (1080p) : son illisible dans le navigateur intégré, elle est ignorée pour les angles.
- Non vérifié : avec de vraies vidéos filmées en même temps (il n'y en a pas encore) ; avec les vraies vidéos sur PC (Chrome) et sur téléphone ; « ⟳ Dossier » (pas de sélecteur de dossier dans le navigateur intégré). Le navigateur intégré refuse le service worker (erreur dans la console, déjà présente avant).

## Vidéos

- Les vidéos de cours sont sur OneDrive, nommées « AAAA-MM-JJ Danse [Niveau] [- vidéo n] [id].mp4 ». Elles ne vont jamais dans le dépôt.
- Emplacement, origine et méthode pour récupérer les nouvelles : `NOTES-LOCALES.md` (sur le PC seulement, ignoré par Git).
- Avant tout partage : demander l'accord du prof et des élèves filmés.

## Prochaine étape

1. Essayer `feat/multi-angle` (qui contient `feat/fondations`) avec les vraies vidéos, PC Chrome puis téléphone ; au prochain cours, filmer une démo avec deux téléphones pour essayer les angles. Puis fusionner dans `main`.
2. Étape 2 de `SPEC.md` : OneDrive pour moi seul (connexion Microsoft, vidéos lues dans OneDrive, fiches synchronisées). Il faut d'abord créer une inscription d'appli gratuite chez Microsoft (Entra) : Claude donne la marche à suivre.
3. Ensuite : catalogue de passes (étape 4), grilles par danse et annotations (étape 5).
