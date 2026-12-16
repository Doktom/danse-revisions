# Reprise

Branche : `feat/drive-sync`. `main` = `feat/drive-sync` (2026-12-16) : étapes 1 à 4, nouvelle interface, Journal, correctifs de synchronisation en ligne.

## Cap

Le cahier des charges est dans `SPEC.md` : catalogue de passes et enchaînements, multi-angle synchronisé par la musique, bachata / salsa / kizomba. Version 1 pour moi seul ; le partage avec d'autres élèves viendra plus tard. Choix du 2026-12-16 pour l'étape 2 : **Google Drive** (mon compte Google, privé), à la place d'OneDrive : vidéos dans un dossier « Révisions danse » créé par l'appli, fiches dans le dossier caché de l'appli. Cloudflare R2 + Supabase seulement plus tard, pour le partage.

## État (2026-12-16)

- **Étape 2 (Google Drive) en service** : projet Google Cloud « revisions-danse » (gratuit, mode Test, mon compte en utilisateur test), ID client public dans `config.js`, origines `https://doktom.github.io` et `http://localhost:8766`. Les 25 vidéos sont dans le dossier Drive « Révisions danse » (privé, non partagé) ; les fiches dans le dossier caché de l'appli. Le PC (Brave, lancer.cmd) est connecté et synchronisé ; vérifié depuis le site en ligne : 19 cours, chapitres et comptes présents, vidéo téléchargée depuis Drive et lue.
- **Correctif synchronisation** (`61a1934`) : deux appareils synchronisant au même moment s'écrasaient (vu entre Brave et le navigateur intégré). Désormais l'écriture vérifie la version du fichier Drive ; si elle a changé : relecture, fusion, nouvel essai. Testé sur le faux Drive.
- **Nouvelle interface** (`0c42013`) : thèmes clair / sombre / automatique (bouton soleil-lune, `ui.js`), barre du haut fixe, menu ⋯ flottant, cours en grille, lecteur sur deux colonnes à partir de 1024 px. **Miroir retiré.**
- **Journal** (`c6d13a9`, `journal.js`) : rubrique qui range les cours par ancienneté de la dernière révision, avec chiffres clés et jours de révision des 8 dernières semaines ; un appui ouvre l'onglet Révision. Chaque révision est gardée dans `review.history` (les anciennes ne connaissent que la dernière date).
- Remarques : deux cours apparaissent en double (1er déc. Avancé, 13 oct. Inter : un cours d'une vidéo + un autre) — classement venu de Brave, à regrouper avec ✎ si ce n'est pas voulu. La déclaration des champs `drive.file` / `drive.appdata` dans Google Auth Platform ne s'est pas enregistrée (inutile en mode Test).
- Le navigateur intégré garde sur localhost:8766 une copie de test (déconnectée de Drive) : ne pas la reconnecter.
- **Cours en double** (`020d56f`) : un même cours créé sur deux appareils est désormais réuni tout seul dans le plus ancien (13 oct. Inter et 1er déc. Avancé réglés). **Mises à jour immédiates** (`cc2204f`) : le service worker revalide le cache HTTP (Pages le garde 10 min).
- **Essai « une journée complète » : 1er déc. Avancé** (fait depuis le site en ligne, dans Drive) : vidéo 1 « Explication sans musique » (6 chapitres), vidéo 2 « En musique » (5 chapitres, grille à 120,8 BPM, « 1 » à vérifier), notes du cours, 5 passes aux noms provisoires (Position ouverte deux mains, Côte à côte enlacés, Fermeture et inclinaison, Tour fille, Sortie côte à côte et styling ; extraits dans les deux vidéos, ceux de la vidéo 2 approximatifs), enchaînement « Enchaînement du 1er déc. (Avancé) ». Vocabulaire : dire « tour fille », pas « tour de la cavalière ».
- **Brave sur doktom.github.io** contient une vieille copie locale jamais connectée (cours « Sans date » facebook_reel…, WhatsApp Video…) : ne pas la connecter telle quelle (elle enverrait ces doublons dans Drive). Effacer les données du site dans Brave, puis Connecter Google Drive.

## Historique (2026-12-15)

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
- Revue des 25 vidéos du dossier BACHATA (dont 2 du festival Normandie SBF 2025, à la racine du dossier) le 2026-12-15 :
  - Aucune paire filmée sous deux angles. Pour la démo, un angle simulé de la démo du 8 déc. (recadrée, son filtré, à partir de 20 s) a été ajouté dans l'appli du navigateur intégré seulement : relié tout seul à 19,992 s.
  - Une seule vidéo collective (toute la classe danse) : « 2026-10-13 Bachata Inter - vidéo 2 ». Les autres montrent les profs. Retirée de l'appli du navigateur intégré ; sur tes appareils, la retirer avec ✎ → Supprimer.
  - « 2026-09-29 Bachata - vidéo 1 » (1080p) reste illisible dans le navigateur intégré : ni images ni son, impossible de dire si elle est collective ou si c'est un autre angle de la vidéo 2.
- Vidéos retirées de l'appli : gardées dans une liste « écartées » (réglage `excluded`, exportée avec les notes) ; la synchronisation du dossier ne les réimporte plus. « + Vidéos » avec le fichier les remet.
- Tag multi-angle : macaron « 🎥 N » sur la vignette du cours, badge rose « 🎥 N angles », 🎥 dans la liste des vidéos du cours.
- **Étape 4 (Catalogue) faite sur `feat/catalogue`** :
  - Bibliothèque : rubriques Cours / Passes / Enchaînements sous le sélecteur de danse (adresses `#/passes`, `#/enchainements`).
  - Lecteur, onglet « Passes » : « + Passe ici » (touche P) propose la boucle en cours, sinon la phrase de 8 temps en cours, sinon le chapitre, sinon 8 s ; ◀ ▶ règlent début et fin par phrase de 8 (à la seconde sans grille), l'extrait tourne en boucle derrière. Un nom déjà connu ajoute l'extrait à la passe existante. Liste des passes du cours (aussi vues depuis un autre angle, par le décalage), repères bleus sur la barre, « Enchaînement du cours ».
  - Passe : extraits `{ id, videoId, start, end, thumb }` en secondes de la vidéo (angle conseillé = `videoId`, modifiable dans la fiche). Une vidéo retirée : ses extraits passent sur un autre angle, sinon disparaissent.
  - Catalogue : recherche (nom, étiquettes, notes, date), filtres niveau et étiquette, tri récentes / A → Z. Fiche (`#/p/<id>`) : nom, niveau, étiquettes, état, extraits (▶ revoir en boucle), notes leader / follower, enchaînements.
  - Enchaînements (`#/s/<id>`) : passes dans l'ordre (↑ ↓ ×), notes, « ▶ Jouer à la suite » (chaque passe une fois, puis la suivante, en boucle ; barre ‹ › ✕ dans le lecteur).
  - Boutons ‹ : historique propre à l'appli (`track` dans `pstate.js`).
  - Corrigé : une vidéo .webm à durée d'abord inconnue avec une grille de comptes faisait planter l'onglet (blocs de 8 calculés jusqu'à l'infini).
  - Testé dans le navigateur intégré sur la démo du 8 déc. et son angle simulé. Passes de test laissées dans ce navigateur : Hammerlock, Dip latéral, Cross body lead, et deux enchaînements.
- Non vérifié : avec de vraies vidéos filmées en même temps (il n'y en a pas encore) ; avec les vraies vidéos sur PC (Chrome) et sur téléphone ; « ⟳ Dossier » (pas de sélecteur de dossier dans le navigateur intégré). Le navigateur intégré refuse le service worker (erreur dans la console, déjà présente avant).

- **Étape 2 (Google Drive) codée sur `feat/drive-sync`** (2026-12-16) :
  - `gdrive.js` (accès Drive), `cloud.js` (synchronisation), `config.js` (ID client, vide tant que le projet Google Cloud n'est pas créé).
  - Menu ⋯ → « Connecter Google Drive ». Ensuite tout est automatique : fiches relues à l'ouverture, envoyées 4 s après chaque modification ; vidéos de l'appareil envoyées dans Drive ; vidéos absentes téléchargées à l'ouverture (ou « Télécharger toutes les vidéos »). Bandeau de progression, rappel « touchez ici pour synchroniser » quand le jeton d'une heure a expiré.
  - Suppressions transmises (traces datées, réglage `deleted`) ; une vidéo supprimée va dans la corbeille de Drive. Une fiche vierge ne remplace jamais une fiche remplie.
  - Avant : `6973b22` corrige l'import des notes d'un autre appareil (vidéos renommées « (1) », reconnues à leur taille).
  - Testé avec un faux Drive local (`fakeDrive` dans localStorage, seulement sur localhost) et deux « appareils » (localhost et 127.0.0.1) : envoi des 3 vidéos et des fiches, téléchargement et lecture, note / passe / suppression du « téléphone » reçues par le « PC », corbeille, reconnexion.
  - Pas encore testé avec le vrai Google : il faut le projet Google Cloud (voir plus bas).

## Vidéos

- Vérifié le 2026-12-15 (toutes les branches, tout l'historique) : aucune vidéo ni image dans le dépôt, aucun objet de plus de 500 Ko, `NOTES-LOCALES.md` jamais envoyé, aucun chemin OneDrive ni nom de prof. `.gitignore` bloque `*.mp4 *.mov *.webm *.m4v`.
- Dans l'appli, les vidéos sont copiées dans le stockage du navigateur de chaque appareil : elles ne passent jamais par GitHub Pages ni par un serveur.
- Les vidéos de cours sont sur OneDrive, nommées « AAAA-MM-JJ Danse [Niveau] [- vidéo n] [id].mp4 ». Elles ne vont jamais dans le dépôt.
- Emplacement, origine et méthode pour récupérer les nouvelles : `NOTES-LOCALES.md` (sur le PC seulement, ignoré par Git).
- Avant tout partage : demander l'accord du prof et des élèves filmés.

## Prochaine étape

1. PC : dans Brave sur doktom.github.io, effacer les données du site puis Connecter Google Drive ; vérifier le 1er déc. (chapitres, passes, enchaînement). Compléter les noms des passes et recaler le « 1 ». Supprimer la vidéo collective du 13 oct. (vidéo 2) avec ✎ → Supprimer.
2. Téléphone : ouvrir le site, effacer les données de l'ancienne version, menu ⋯ → Connecter Google Drive (compte de la synchro). Vérifier cours, notes, Journal, lecture d'une vidéo.
3. Ensuite supprimer la copie manuelle des vidéos faite à la main dans Drive (hors du dossier « Révisions danse »).
4. Au prochain cours, filmer une démo avec deux téléphones pour essayer les angles.
5. Ensuite : grilles par danse et annotations (étape 5), révision par passe et mode entraînement (étape 6).
