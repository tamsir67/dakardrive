# Corrections apportées à DakarDrive

## Version 1.2.1 (7 décembre 2026) : mise en ligne sur Render

**84 tests backend et 27 tests frontend** passent.

| # | Fichier | Problème | Correction |
|---|---|---|---|
| 1 | — | Aucune configuration pour Render : le `docker-compose.yml` vise un VPS avec Caddy | `render.yaml` (base PostgreSQL 16 gratuite + un seul service web), `Dockerfile.render`, l'API sert le site compilé (`FRONTEND_DIR`), guide `DEPLOIEMENT-RENDER.md` |
| 2 | `backend/src/config.ts` | En production, les codes SMS ne pouvaient pas s'afficher : impossible de s'inscrire sur une démonstration sans passerelle SMS | `DEMO_INSTANCE=true` autorise `OTP_DEV_MODE` en production (instance de démonstration uniquement) |
| 3 | `frontend/src/lib/phone.ts`, `backend/src/lib/phone.ts` | Un numéro **copié-collé** (contacts, WhatsApp) contient des caractères invisibles : l'inscription affichait « Une erreur inattendue est survenue » sans contacter le serveur | Seuls les chiffres et le « + » initial sont gardés ; numéro invalide = message clair (`UserError`) ; erreurs imprévues détaillées dans la console |
| 4 | `frontend/src/lib/api.ts` | Pendant un redéploiement ou le réveil du service gratuit, Render renvoie 502/503 : le catalogue affichait « Le service est momentanément indisponible » | Les lectures (GET) sont relancées automatiquement jusqu'à 3 fois (1,5 s, 3 s, 6 s) ; les écritures ne sont jamais rejouées |

## Version 1.2 (6 décembre 2026) : connexion par profil et inscription libre

Demande : chaque profil (administrateur, locataire, propriétaire, agence, mécanicien…) se connecte avec son identifiant et son mot de passe, et un utilisateur peut créer son compte lui-même. Le zip « Dakardrive_ver0-main » renvoyé le 6 décembre est identique à celui du 28 novembre (ancienne version React + Firebase, déjà refondue) : le travail part de la version 1.1. **78 tests backend et 23 tests frontend** passent (16 + 2 nouveaux).

### Ce qui manquait ou posait problème en 1.1

| # | Fichier (v1.1) | Problème | Correction |
|---|---|---|---|
| 1 | `backend/src/routes/auth.ts` (`/auth/login`) | Connexion par mot de passe seulement avec un e-mail : un mécanicien, une agence ou un locataire sans e-mail ne pouvait se connecter que par code SMS | Identifiant = numéro de téléphone (77 123 45 67, +221…) **ou** e-mail ; l'ancien champ `email` reste accepté |
| 2 | `backend/src/routes/auth.ts` | Aucune inscription : le compte se créait implicitement à la première connexion SMS, sans mot de passe, et le profil se complétait ensuite | Nouvelle route `POST /auth/register` : nom, téléphone confirmé par code SMS, e-mail facultatif, mot de passe, profil, consentement. Profils possibles : locataire, propriétaire, agence, chauffeur ; **admin, mécanicien et livreur refusés** (400) |
| 3 | `backend/src/routes/auth.ts` | Pas de « mot de passe oublié » | Nouvelle route `POST /auth/password/reset` (code SMS + nouveau mot de passe) ; toutes les autres sessions sont fermées |
| 4 | `backend/src/routes/me.ts:62` | Une session volée (téléphone déverrouillé, ordinateur partagé) suffisait à changer le mot de passe et prendre le compte | Le mot de passe actuel est exigé pour en changer (`currentPassword`, erreur `INVALID_CURRENT_PASSWORD`) |
| 5 | `backend/src/routes/auth.ts` | Force brute sur un compte possible depuis plusieurs adresses IP (seule limite : 10 essais par IP et par 15 minutes) | Verrouillage du compte 15 minutes après 5 mots de passe erronés consécutifs (`ACCOUNT_LOCKED`) ; un code SMS valide le déverrouille |
| 6 | `backend/src/routes/auth.ts` | Un code SMS demandé pour se connecter pouvait servir à n'importe quoi | Usage du code enregistré (`purpose` : login, register, reset) ; un code ne sert qu'à son usage |
| 7 | `backend/src/routes/me.ts` | Mot de passe : 10 caractères suffisaient (« aaaaaaaaaa » accepté) | 10 caractères minimum avec au moins une lettre et un chiffre (même règle sur le site) |
| 8 | `backend/seeds/demo.sql` | Comptes démo sans mot de passe | Mot de passe démo `Dakar2026demo` pour admin, locataire, agence, propriétaire, mécanicien et chauffeur (seulement si `SEED_DEMO=true`) |
| 9 | `frontend/src/components/AuthDialog.tsx` | Fenêtre de connexion centrée sur le SMS, mot de passe « défini depuis Mon espace » | Onglets « Se connecter » (identifiant + mot de passe, liens « Mot de passe oublié ? » et « Recevoir un code par SMS ») et « Créer un compte » |
| 10 | `frontend/src/pages/AccountPage.tsx:570` | Le bloc mot de passe n'apparaissait que pour les comptes ayant un e-mail | Toujours affiché ; demande le mot de passe actuel si le compte en a déjà un |

### Base de données

Nouvelle migration `backend/migrations/0003_auth_mot_de_passe.sql` (aucune migration existante modifiée) : colonnes `users.failed_login_count` et `users.locked_until`, colonne `otp_codes.purpose`. Les nouvelles routes sont décrites dans `backend/openapi.yaml`.

### Tests ajoutés

`backend/test/auth.test.ts` (16 tests) : connexion de chaque profil démo par téléphone et par e-mail, message identique compte existant ou non, verrouillage puis déblocage par SMS, inscription complète, refus des profils admin / mécanicien / livreur, code de connexion refusé pour l'inscription, doublons, mot de passe faible, consentement, mot de passe oublié (anciennes sessions fermées), changement de mot de passe. Frontend : onglet d'inscription (profils proposés) et règle de mot de passe.

### Reste à faire

- Passerelle SMS réelle (codes encore affichés à l'écran en démonstration).
- Création directe d'un compte mécanicien par l'administrateur : aujourd'hui, la personne s'inscrit puis l'administrateur change son rôle dans le back-office.

## Version 1.1 (29 novembre 2026) : relecture de la version 1

Les 72 tests de la version 1 passaient tous ; les bogues ci-dessous ont été trouvés en relisant le code ligne à ligne. Les numéros de ligne renvoient aux fichiers de la **version 1**. Chaque bogue du serveur a désormais un test de non-régression (`backend/test/corrections.test.ts`, 10 tests) : **62 tests backend et 21 tests frontend** passent.

### Serveur (API)

| # | Fichier : ligne (v1) | Bogue et conséquence | Cause | Correction |
|---|---|---|---|---|
| 1 | `backend/src/routes/catalog.ts:202` | Modifier une annonce (par exemple seulement le prix) désactivait la réservation instantanée, le chauffeur, la livraison AIBD et remettait les km inclus à 200 | Avec Zod 4, `.partial()` réapplique les valeurs par défaut (`default(false)`) aux champs absents | Schéma de modification sans valeurs par défaut (`VehiclePatch`) |
| 2 | `backend/src/routes/me.ts:59` | Un utilisateur dont les pièces étaient refusées restait « refusé » pour toujours, même après avoir envoyé des pièces corrigées | Condition `kyc_status !== 'rejected'` inversée | Toute modification des pièces repasse en « vérification en cours » |
| 3 | `backend/src/lib/bookingService.ts:55-60` | Une réservation pouvait être créditée deux fois (demande Wave puis Orange Money validées toutes les deux) ou créditée après son annulation | Aucun contrôle du montant restant dû ni du statut de la réservation | Paiement refusé (`PAYMENT_NOT_APPLICABLE`) s'il dépasse le total ou si la réservation n'est plus payable ; une seule demande active par réservation |
| 4 | `backend/src/lib/bookingService.ts:58` | Un client qui validait le paiement sur son téléphone juste après les 15 minutes était débité mais la réservation n'était jamais confirmée | La notification de l'opérateur était rejetée pour un paiement « expiré » | Un paiement expiré confirmé par l'opérateur est crédité (si la réservation est toujours payable) |
| 5 | `backend/src/routes/payments.ts:71-80` | Réutiliser une clé d'idempotence (double clic après changement de moyen de paiement) renvoyait « Cet élément existe déjà » | La clé était enregistrée mais jamais utilisée pour retrouver la demande (contrainte `UNIQUE`) | Recherche par clé d'abord ; nouvelle demande sans clé si le moyen de paiement change |
| 6 | `backend/src/routes/payments.ts:78` | Paiement en espèces impossible à confirmer : la demande expirait 15 minutes après sa création, alors que l'argent est remis le jour du départ | Même durée de validité que Wave et Orange Money | La demande en espèces reste valable jusqu'au lendemain du départ |
| 7 | `backend/src/routes/bookings.ts:203` | Réservation en espèces avec acompte : le solde n'était jamais exigé ni enregistré avant la remise des clés | Le contrôle du solde excluait les espèces | Espèces = paiement intégral en une fois (plafond sur le total) ; solde exigé pour tous les moyens de paiement |
| 8 | `backend/src/server.ts:16` (et absence de tâche) | Une demande sans réponse ou une réservation jamais payée bloquait les dates du véhicule indéfiniment (le SMS annonçait pourtant « Répondez sous 12 h ») ; la première tâche planifiée ne tournait qu'une heure après le démarrage | Aucune expiration des réservations en attente | Expiration automatique : 12 h sans réponse du propriétaire, 24 h sans acompte ; tâches lancées au démarrage puis toutes les 15 minutes |
| 9 | `backend/migrations/0001_schema_initial.sql:171`, `catalog.ts:125` | Un véhicule dont la location était en litige (encore chez le locataire) pouvait être réservé une seconde fois sur les mêmes dates | Le statut « litige » n'était pas dans la contrainte anti-chevauchement ni dans la recherche | Nouvelle migration `0002_litige_bloque_calendrier.sql` et recherche corrigée |
| 10 | `backend/src/app.ts:34` | La limitation de débit (codes SMS, connexion) pouvait être contournée en envoyant un faux en-tête `X-Forwarded-For` à chaque requête | `trustProxy: true` fait confiance à n'importe quel en-tête | Nombre de relais de confiance fixé (`TRUST_PROXY_HOPS` : 1 = nginx, 2 = Caddy + nginx) ; l'API n'est plus exposée sur Internet en production |
| 11 | `backend/src/routes/operations.ts:72` | Un mécanicien pouvait déclarer un véhicule « Apte » avec une grille vide | Seuls les points cochés « non conforme » étaient contrôlés | « Apte » exige les 12 points renseignés |

### Site web

| # | Fichier : ligne (v1) | Bogue et conséquence | Correction |
|---|---|---|---|
| 12 | `frontend/src/lib/api.ts:36` | Pendant un redémarrage, nginx renvoie une page HTML (502) : l'analyse JSON plantait et l'utilisateur voyait « erreur inattendue » | Message « service momentanément indisponible » |
| 13 | `frontend/src/components/BookingDialog.tsx:62, 77` | Le site annonçait 24 h au propriétaire pour répondre, le SMS 12 h | 12 h partout (et appliqué par le serveur) |
| 14 | `frontend/src/components/BookingDialog.tsx:100, 110` | Prix affichés par défaut faux avant le chargement de la configuration (chauffeur 15 000 au lieu de 25 000, assurance 5 000 au lieu de 8 500 FCFA) | Valeurs alignées sur le serveur |
| 15 | `frontend/src/components/BookingDialog.tsx:44` | Espèces : plafond vérifié sur le total côté site mais sur l'acompte côté serveur (messages contradictoires) | Une seule règle : paiement intégral en espèces, plafond sur le total, devis recalculé |
| 16 | `frontend/src/pages/AccountPage.tsx:191` | La fenêtre d'annulation annonçait « annulation gratuite » jusqu'à 36 h du départ alors que le serveur retenait déjà 50 % | Calcul en heures, sur l'heure de Dakar, comme le serveur |
| 17 | `frontend/src/pages/AccountPage.tsx:114` | Un locataire en espèces n'avait aucun bouton pour déclarer le paiement du solde | Bouton « Déclarer le paiement en espèces » |
| 18 | `frontend/src/pages/AccountPage.tsx:547, 579` | « Télécharger mes données » : téléchargement annulé sur Safari et Firefox, aucune erreur affichée en cas d'échec | Adresse révoquée après 10 s, message d'erreur |
| 19 | `frontend/src/components/HandoverDialog.tsx:11` | Les photos prises avec le téléphone (4 à 8 Mo) étaient refusées (limite 5 Mo) et l'envoi de 6 photos en 3G prenait plusieurs minutes | Photos redimensionnées à 1600 px dans le navigateur (≈ 250 Ko chacune) avant l'envoi |
| 20 | `frontend/src/pages/GpsPage.tsx:11` | Marqueurs invisibles sur la carte Google quand `VITE_GOOGLE_MAPS_MAP_ID` est vide (cas par défaut avec Docker) | `||` au lieu de `??` |
| 21 | `frontend/src/pages/CatalogPage.tsx:125` | Effacer la date de départ laissait une recherche et un tunnel de réservation avec une date vide | Dates vides traitées comme invalides |
| 22 | `frontend/src/pages/CatalogPage.tsx` | Le filtre « carburant » existait mais n'était jamais affiché | Ajouté dans la feuille « Filtres » |

### Design (version 1.1)

- Mobile d'abord : recherche (zone + dates) directement dans l'accueil, filtres rapides en pastilles défilantes, filtres avancés dans une feuille, barre d'onglets en bas d'écran (zone du pouce), fenêtres en « feuilles » glissantes avec le prix total et le bouton toujours visibles.
- Couleurs du logo : encre `#0F172A`, émeraude `#10B981` (texte et boutons en `#047857`, contraste 5,5:1), ambre `#F59E0B` pour le focus clavier et les notes.
- Accessibilité : cibles tactiles de 44 à 48 px, texte de base 16 px, focus visible, filtres annoncés (`aria-pressed`), navigation au clavier conservée (lint jsx-a11y strict).
- 3G : police hébergée sur le site (27 Ko, plus d'appel à Google Fonts), logos SVG allégés (27 Ko → 7 Ko, métadonnées retirées), photo d'accueil préchargée, premières photos du catalogue chargées en priorité, squelettes de chargement. Première page : environ 105 Ko de JavaScript et CSS compressés.
- Nouvelles sections d'accueil : « Louer en 3 étapes », offre propriétaires, avis, questions fréquentes (sans JavaScript supplémentaire).

## Version 1 (28 novembre 2026) : depuis la version 0

Point de départ : `Dakardrive_ver0-main.zip` (application unique React + Firebase, avec un petit serveur Express de démonstration). Chaque point ci-dessous a été constaté dans le code d'origine puis corrigé.

### 1. Le projet ne s'installait pas et ne se construisait pas correctement

| Problème constaté | Correction |
|---|---|
| `npm install` échouait (conflit de versions esbuild 0.25 / Vite 8, ESLint 10 avec un plugin Firebase incompatible) | Dépendances revues et verrouillées ; `npm ci` passe dans les deux projets |
| `npm start` lançait `node server.ts` (TypeScript non compilé) | Backend compilé en JavaScript (`npm run build`, `npm start` sur `dist/`) |
| Un seul fichier JavaScript de 1 Mo pour tout le site | Découpage : pages chargées à la demande, page d'accueil ≈ 19 Ko compressés + React |
| Paquet nommé `react-example`, dépendances inutilisées (`@google/genai`, `motion`) | Paquets `@dakardrive/backend` et `@dakardrive/frontend`, dépendances inutiles supprimées |
| Photos d'environ 850 Ko chacune | Photos converties en WebP (30 à 120 Ko) avec une variante mobile 640 px |
| `firestore.rules.test.ts` ne contenait aucun test réel | 52 tests backend (règles métier + API sur une vraie base PostgreSQL) et 20 tests frontend |

### 2. Séparation backend / frontend

| Avant | Après |
|---|---|
| Le navigateur écrivait directement dans Firestore, y compris pour l'administration | API REST unique (`backend/`, 63 routes) ; le site (`frontend/`) n'a plus aucun accès direct à la base |
| Pas de contrat d'API | Contrat OpenAPI 3.1 (`backend/openapi.yaml`, servi sur `/api/docs`) ; un test vérifie que chaque route est documentée |
| Configuration et déploiement mêlés | Deux projets autonomes, chacun avec ses dépendances, sa configuration, son Dockerfile et son README ; `docker-compose.yml` pour la pile complète |
| Aucune intégration continue | CI GitHub : typage, lint, tests, build, audit de sécurité des dépendances, images Docker |

### 3. Sécurité (référentiel OWASP)

| Faille constatée | Correction |
|---|---|
| Clé d'API Firebase et configuration versionnées (`firebase-applet-config.json`) | Firebase supprimé ; secrets uniquement en variables d'environnement, l'API refuse de démarrer en production si l'un manque |
| Administrateur désigné par une adresse e-mail écrite en dur dans le code | Rôles stockés en base, attribués par un administrateur, vérifiés côté serveur à chaque requête |
| Prix calculé dans le navigateur et envoyé au serveur : un client pouvait payer le prix de son choix | Le serveur calcule seul tous les montants (devis, acompte, solde, commission) |
| Routes de paiement et de géorepérage sans authentification ni validation ; codes USSD générés avec `Math.random` | Authentification obligatoire, validation stricte de chaque entrée (Zod), références aléatoires cryptographiques, notifications des opérateurs signées HMAC-SHA256, paiements idempotents |
| Positions GPS en direct et plaques d'immatriculation publiques | Masquées au public ; visibles seulement par le propriétaire et l'administration (plaque visible par le locataire après confirmation) |
| Aucune protection contre la double réservation | Contrainte d'exclusion PostgreSQL : deux locations ne peuvent pas se chevaucher sur un même véhicule |
| Aucune limite de requêtes | Limitation de débit globale et renforcée sur l'envoi de codes SMS (3 par 15 min) et les essais (5 par code) |
| Session conservée dans `localStorage` / `sessionStorage` | Jeton d'accès de 15 min en mémoire uniquement ; renouvellement par cookie `httpOnly`, `SameSite=Strict`, rotation à chaque usage, déconnexion de tous les appareils |
| Téléversements non contrôlés | Images vérifiées par leur signature binaire (JPEG, PNG, WebP), 5 Mo maximum, noms aléatoires de 128 bits |
| Pas d'en-têtes de sécurité | Helmet côté API ; CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` côté site (nginx) |
| Pas de traçabilité | Journal d'audit des actions sensibles |
| Immobilisation à distance sans garde-fou | Refusée tant que le véhicule roule à plus de 5 km/h, motif tracé |

### 4. Bogues fonctionnels

| Bogue | Correction |
|---|---|
| Dates de réservation écrites en dur (20 et 24 novembre 2026), déjà passées | Dates proposées à partir d'aujourd'hui (fuseau Africa/Dakar), impossible de choisir une date passée |
| Données de démonstration mélangées aux vraies données | Données fictives séparées (`backend/seeds/demo.sql`), désactivées par défaut en production |
| Règles contradictoires : caution « 24 h » à un endroit et 72 h ailleurs ; solde « au check-in » contre 48 h avant le départ ; rayon de zone de 32 km côté serveur contre 28 km côté site | Une seule source de vérité côté serveur, réglable dans le back-office et lue par le site (`/api/v1/config`) |
| Prise de photo factice (seule une date était enregistrée) et position GPS figée au premier rendu | Vraies photos (appareil du téléphone), téléversées et liées à l'état des lieux ; position lue au moment de la validation ; signature manuscrite |
| Inscription « en attente » stockée dans le navigateur et perdue | Profil enregistré côté serveur, consentement horodaté |
| Commission DakarDrive affichée au locataire | Affichée seulement au propriétaire (montant net reçu) et à l'administration |
| Onglet « Architecture & SQL » visible par les clients | Retiré de l'interface ; la documentation technique est dans `docs/` et `openapi.yaml` |
| Photos de véhicules réutilisées pour des modèles différents | Photo neutre lorsqu'aucune photo du modèle n'existe |

### 5. Accessibilité et qualité d'interface (WCAG 2.1 AA)

- Fenêtres modales natives accessibles (focus piégé, Échap, retour du focus), chaque champ relié à son libellé, son aide et son message d'erreur.
- Lien d'évitement, focus visible, navigation au clavier dans les onglets, `aria-current` sur la page active, tableaux avec en-têtes, messages d'erreur annoncés aux lecteurs d'écran.
- Cibles tactiles de 44 px minimum, aucun débordement horizontal sur mobile (vérifié à 375 px), animations réduites si l'utilisateur le demande.
- Règles d'accessibilité vérifiées automatiquement à chaque lint (`eslint-plugin-jsx-a11y`, configuration stricte).
- Messages d'erreur réseau explicites (« Vérifiez votre réseau 4G/Wi-Fi »), écran de secours en cas d'erreur d'affichage.

### 6. Contexte sénégalais

- Montants en francs CFA (XOF), sans décimales, format « 85 000 FCFA » qui ne se coupe jamais.
- Paiement Wave (recommandé) et Orange Money (code USSD #144#), carte, virement entreprises, espèces plafonnées à 300 000 FCFA.
- Connexion par SMS avec numéros +221 (70, 75, 76, 77, 78, 33) et numéros étrangers pour la diaspora.
- Villes et zones : Dakar (Almadies, Plateau, Mermoz…), AIBD, Saly, Petite Côte, Thiès, Saint-Louis ; livraison au terminal de l'AIBD.
- Immatriculations sénégalaises (format DK-1234-AB), alertes aux postes frontières (Rosso, Karang, Kidira, Kalifourou).
- Français par défaut, anglais et wolof en option.
- Loi n° 2008-12 : consentement versionné, export des données, suppression du compte, mention de la CDP.

### 7. Ce qui reste à faire avant un lancement réel

- Brancher une passerelle SMS (codes de connexion), les contrats marchands Wave et Orange Money, et les boîtiers GPS (les points d'entrée sont prêts et documentés).
- Faire valider les textes juridiques (`docs/legal/`) par un avocat sénégalais et déclarer les traitements à la CDP.
- Faire relire les traductions wolof par un locuteur natif ; les pages connectées sont pour l'instant en français uniquement.
- L'application mobile (Expo) de la version précédente n'est pas reprise dans cette livraison.
