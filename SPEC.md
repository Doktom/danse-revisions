# Cahier des charges : Révisions danse

Appli sur mesure pour réviser ses cours de danse en vidéo et tenir un **catalogue de passes**, en **bachata**, **salsa** et **kizomba**. On commence par la bachata. L'appli fonctionne sur téléphone (Android et iPhone) et sur PC.

**Version 1 : pour moi seul** (leader). Le partage avec d'autres élèves, leaders comme followers, viendra dans une mise à jour (voir 5) ; les choix faits dès maintenant ne doivent pas l'empêcher.

## 1. Principes

- **Les vidéos restent disponibles.** Une vidéo ajoutée une fois est accessible sur tous mes appareils (téléphone et PC), sans réimport. Elle est rangée dans mon Google Drive (privé, derrière mon compte Google), dans un dossier créé par l'appli, et chaque appareil la télécharge à la première ouverture.
- **La danse d'abord.** Tout est rangé par danse : bibliothèque, catalogue, grille de comptes.
- **Le temps musical comme repère.** On navigue, on boucle et on annote en phrases de 8 temps, pas seulement en secondes.
- **Plusieurs angles, un seul instant.** Quand plusieurs téléphones filment la même démo, on passe d'un angle à l'autre sans perdre le moment.
- **Les deux rôles notés.** Je danse leader, mais une passe peut porter des notes leader et follower : ce sera utile quand l'appli sera partagée.

## 2. Notions

| Notion | Ce que c'est |
|---|---|
| **Danse** | Bachata, Salsa ou Kizomba. |
| **Cours** | Une date, une danse, un niveau (Débutant, Inter, Avancé, Stage), éventuellement un prof et un lieu. |
| **Vidéo** | Un fichier filmé pendant un cours, par un membre. |
| **Moment** | Une démo filmée par une ou plusieurs vidéos en même temps. Chaque vidéo a un **décalage** qui la cale sur une horloge commune, trouvé automatiquement par la musique. |
| **Grille** | Le tempo et la position du « 1 » d'un moment : elle découpe le temps en phrases de 8. Elle dépend de la danse (voir 4). |
| **Passe** | Un extrait nommé d'un moment (début et fin, en phrases de 8), avec danse, niveau, étiquettes, notes leader, notes follower, et un angle conseillé. Une même passe peut avoir plusieurs extraits (plusieurs cours, plusieurs démos). |
| **Enchaînement** | Une suite ordonnée de passes (la chorégraphie d'un cours, un enchaînement à retenir). |
| **Annotation** | Une remarque posée sur un temps précis d'un moment (« sur le 5 : main gauche qui descend »), pour un rôle ou pour les deux. |

## 3. Écrans

### Bibliothèque
- Sélecteur de danse en haut (Bachata / Salsa / Kizomba), retenu d'une visite à l'autre.
- Cours classés par mois, onglets de niveau, recherche, carte « À réviser aujourd'hui ».
- Ajout de vidéos : depuis le téléphone (galerie) ou le PC (dossier OneDrive). L'appli repère les vidéos d'un même moment et les regroupe.

### Lecteur de moment
- Vidéo en haut, fixée. Choix de l'**angle** d'un geste (vignettes des autres vidéos du moment). Le changement garde l'instant.
- Commandes : lecture, vitesse (1× → 0,75× → 0,5×), ±5 s par double appui. (Miroir retiré le 2026-12-16.)
- **Grille de 8** : compte affiché sur la vidéo, phrase précédente / suivante, boucle d'une ou plusieurs phrases.
- **Annotations** sur les temps, filtrées par rôle.
- **Créer une passe** : sélectionner des phrases, nommer, étiqueter.

### Catalogue de passes
- Liste par danse, recherche par nom et étiquettes, filtre par niveau, par cours et par date.
- Fiche d'une passe : extraits vidéo (angle conseillé, boucle sur la passe), notes leader / follower, cours où elle a été vue, enchaînements qui la contiennent.

### Enchaînements
- Liste par danse ; une fiche montre les passes dans l'ordre et les joue à la suite.

### Révision
- Révision espacée par **passe** (Difficile → demain, Ça va → intervalle doublé, Facile → triplé), propre à chaque membre.
- Mode entraînement : boucle d'une passe à 0,5× → 0,75× → 1×.

## 4. Grilles par danse

| Danse | Grille |
|---|---|
| Bachata | 8 temps, tap sur 4 et 8. |
| Salsa | 8 temps, pauses sur 4 et 8 ; réglage On1 / On2. |
| Kizomba | Comptage plus libre : grille de 8 facultative, repères posés à la main. |

La détection du tempo actuelle (`tempo.js`) sert de base ; le « 1 » se pose à la main.

## 5. Partage et droits

**Version 1 :** un seul compte (le mien). Les vidéos et les fiches ne sont visibles que par moi. Les données portent déjà l'auteur (`owner`), pour ouvrir le partage plus tard sans tout reprendre.

**Mise à jour future (partage) :**

- Accès **sur invitation uniquement** (lien d'invitation ou adresse e-mail), connexion par lien magique (sans mot de passe).
- Rôles dans l'appli :
  - **Admin** (toi) : invite, gère les cours et le catalogue.
  - **Éditeur** : ajoute des vidéos, crée des passes et des annotations.
  - **Membre** : regarde, ajoute ses notes personnelles et suit sa révision.
- **Commun** à tous : cours, vidéos, moments, grilles, passes, enchaînements, annotations publiques.
- **Personnel** : rôle de danse (leader / follower), notes privées, état de révision.
- **Consentement** : les personnes filmées (prof, élèves) doivent être d'accord pour que les vidéos soient partagées, même en privé. Possibilité de retirer une vidéo à tout moment.

## 6. Architecture

- **Interface** : appli web installable (PWA), comme aujourd'hui, servie par GitHub Pages. Le dépôt reste public ; il ne contient ni vidéo, ni donnée personnelle, ni clé secrète.
Choix du 2026-12-16 : **Google Drive** pour la version 1 (pour moi seul), à la place d'OneDrive (prévu le 2026-12-15) : mes vidéos y sont maintenant. Pas de serveur ni de clé secrète à gérer, gratuit (projet Google Cloud sans facturation).

- **Connexion** : mon compte Google (validation en deux étapes conseillée), Google Identity Services depuis le navigateur, jeton d'une heure, sans code secret. L'ID client (`config.js`) est public par nature ; il ne marche que depuis les adresses déclarées et pour les utilisateurs tests (appli Google en mode « Test »).
- **Droits demandés** : `drive.appdata` (dossier caché de l'appli) et `drive.file` (seulement les fichiers créés par l'appli). L'appli ne voit rien d'autre du Drive ; elle ne peut donc pas lire des vidéos copiées à la main dans Drive : elle envoie ses propres copies.
- **Vidéos** : envoyées par l'appareil qui les a (par morceaux de 8 Mo) dans le dossier « Révisions danse » ; téléchargées par les autres appareils à la première ouverture (ou toutes d'un coup, menu ⋯), puis gardées sur l'appareil. Une vidéo supprimée part dans la corbeille de Drive.
- **Fiches** (cours, moments, passes, enchaînements, notes) : un fichier JSON dans le dossier caché de l'appli, relu à l'ouverture et en revenant sur l'appli, renvoyé 4 s après chaque modification ; fusionné fiche par fiche (la plus récente l'emporte), suppressions comprises (traces datées). Une fiche de vidéo vierge ne remplace jamais une fiche remplie.
- **Hors ligne** : toutes les fiches et les dernières vidéos ouvertes restent sur l'appareil (IndexedDB) ; les modifications faites hors ligne sont envoyées au retour du réseau.
- **Reprise de l'existant** : les fiches et les vidéos de l'appareil partent dans Drive à la première connexion ; une même vidéo renommée sur un autre appareil est reconnue à sa taille exacte.
- **Plus tard, pour le partage** : passer à un stockage pensé pour plusieurs comptes (Cloudflare R2 + Supabase, ou équivalent). L'appli ne passe que par une couche de stockage, qu'on changera à ce moment-là.

## 7. Étapes

1. **Fondations** : découper `app.js` en modules ; nouveau modèle de données (danse, cours, moment, passe, enchaînement) en local ; sélecteur de danse. *Fait le 2026-12-15 (branche `feat/fondations`).*
2. **Google Drive, pour moi seul** : connexion Google, vidéos et fiches synchronisées entre téléphone et PC, hors ligne ; reprise des données actuelles. *Codée et testée avec un faux Drive le 2026-12-16 (branche `feat/drive-sync`).*
3. **Multi-angle** : regroupement en moments, alignement automatique par la musique, changement d'angle dans le lecteur. *Fait le 2026-12-15 (branche `feat/multi-angle`), avant l'étape 2.*
4. **Catalogue** : création de passes depuis le lecteur, fiches, recherche, enchaînements. *Fait le 2026-12-15 (branche `feat/catalogue`).*
5. **Grilles par danse et annotations** sur les temps, par rôle.
6. **Révision par passe** et mode entraînement.
7. **Plus tard : partage** (invitations, rôles admin / éditeur / membre, notes personnelles par membre).

## 8. Questions ouvertes

- Vocabulaire des passes et des étiquettes : à fixer ensemble (noms utilisés en cours).
- Avant tout partage : demander l'accord du prof et des élèves filmés.
- Étape 2 : je crée l'inscription d'appli chez Microsoft (Claude donne la marche à suivre) ; le dossier de vidéos à lire.
- Pour le partage (plus tard) : qui sont les autres utilisateurs, combien, et qui remplit le catalogue.
