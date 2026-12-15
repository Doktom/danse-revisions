# Reprise

Branche : `feat/fondations` (pas encore fusionnée dans `main`)

## Cap

Le cahier des charges est dans `SPEC.md` : catalogue de passes et enchaînements, multi-angle synchronisé par la musique, bachata / salsa / kizomba. Version 1 pour moi seul ; le partage avec d'autres élèves viendra plus tard. Les vidéos seront stockées en ligne, en privé (Supabase + Cloudflare R2, étape 2).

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
- Non vérifié : avec les vraies vidéos sur PC (Chrome) et sur téléphone ; « ⟳ Dossier » (pas de sélecteur de dossier dans le navigateur intégré). Le navigateur intégré refuse le service worker (erreur dans la console, déjà présente avant).

## Vidéos

- Les vidéos de cours sont sur OneDrive, nommées « AAAA-MM-JJ Danse [Niveau] [- vidéo n] [id].mp4 ». Elles ne vont jamais dans le dépôt.
- Emplacement, origine et méthode pour récupérer les nouvelles : `NOTES-LOCALES.md` (sur le PC seulement, ignoré par Git).
- Avant de les stocker en ligne (étape 2) : demander l'accord du prof et des élèves filmés.

## Prochaine étape

1. Essayer `feat/fondations` avec les vraies vidéos (PC Chrome, puis téléphone), puis fusionner dans `main`.
2. Étape 2 de `SPEC.md` : en ligne pour moi seul (compte Supabase, vidéos sur R2, synchro téléphone ↔ PC).
3. Ensuite : multi-angle, catalogue de passes, grilles par danse.
