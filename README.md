# DakarDrive

Plateforme de location de véhicules entre particuliers et agences au Sénégal (Dakar, aéroport AIBD, Saly, Petite Côte, Thiès, Saint-Louis). Prix en francs CFA (XOF), paiement Wave et Orange Money, interface en français (anglais et wolof en option), conformité à la loi n° 2008-12 sur les données personnelles.

## Où en est le projet (7 décembre 2026)

| Évolution | Contenu | PR |
|---|---|---|
| Connexion et inscription | Connexion par identifiant (téléphone ou e-mail) et mot de passe pour tous les profils, inscription libre (locataire, propriétaire, agence, chauffeur), mot de passe oublié par code SMS, verrouillage après 5 échecs | [#1](https://github.com/tamsir67/dakardrive/pull/1) |
| Mise en ligne sur Render | `render.yaml` : un seul service web (l'API sert aussi le site) et une base PostgreSQL gratuite ; redéploiement automatique à chaque fusion sur `main` | [#2](https://github.com/tamsir67/dakardrive/pull/2) |
| Inscription et disponibilité | Numéro copié-collé (contacts, WhatsApp) accepté à l'inscription ; le site relance seul le chargement pendant un redéploiement ou le réveil du service Render | [#4](https://github.com/tamsir67/dakardrive/pull/4) |
| Catalogue de démonstration | 24 véhicules dans les 6 villes, 9 loueurs (4 particuliers, 5 agences), de 17 000 à 140 000 FCFA/jour | [#3](https://github.com/tamsir67/dakardrive/pull/3) |
| Réseaux sociaux | Logos Facebook, Instagram, X, TikTok et LinkedIn en pied de page. **Adresses provisoires** : à remplacer dans `frontend/src/components/SocialLinks.tsx` une fois les comptes créés | [#5](https://github.com/tamsir67/dakardrive/pull/5) |
| Visuels des véhicules | 7 vraies photos et 17 illustrations par modèle (« photo réelle à venir ») ; une photo ajoutée par le propriétaire n'est jamais écrasée | [#6](https://github.com/tamsir67/dakardrive/pull/6) |

## Architecture

Deux projets indépendants qui ne communiquent que par une API REST documentée.

```
dakardrive/
├── backend/            API REST : Node.js 22, Fastify 5, PostgreSQL 16, TypeScript
│   ├── src/            routes, règles métier (domain/), sécurité (lib/)
│   ├── migrations/     schéma SQL versionné
│   ├── seeds/          données de démonstration (fictives)
│   ├── test/           84 tests (unitaires et API sur une vraie base)
│   ├── openapi.yaml    contrat de l'API (OpenAPI 3.1), servi sur /api/docs
│   └── Dockerfile
├── frontend/           Site web : React 19, Vite 8, Tailwind CSS 4, TypeScript
│   ├── src/            pages, composants, client API (27 tests)
│   ├── public/         logo, favicons, photos et illustrations des véhicules (WebP)
│   ├── nginx.conf      service statique + en-têtes de sécurité (CSP…)
│   └── Dockerfile
├── docs/               règles métier, modèles juridiques, spécification cible
├── render.yaml         Blueprint Render (service unique API + site, base PostgreSQL)
├── Dockerfile.render   image Render : le site est compilé puis servi par l'API
├── docker-compose.yml  pile de production (HTTPS Caddy + site + API + base + sauvegardes)
├── docker-compose.local.yml  surcouche pour l'essai sur ordinateur
├── deploy/             Caddyfile (HTTPS) et script de sauvegarde
├── scripts/            génération des secrets (.env)
├── DEPLOIEMENT.md      guide de mise en ligne pas à pas (VPS)
├── DEPLOIEMENT-RENDER.md  mise en ligne sur Render (render.yaml, offre gratuite)
├── CORRECTIONS.md      liste des erreurs corrigées par rapport à la version 0
└── .github/workflows/  intégration continue
```

| | Backend | Frontend |
|---|---|---|
| Port de développement | 4000 | 5173 (relaie `/api` vers 4000) |
| Port Docker | 4000 | 8080 (nginx, relaie `/api` vers l'API) |
| Documentation | `backend/README.md`, `http://localhost:4000/api/docs` | `frontend/README.md` |

## Démarrage rapide avec Docker

Essai sur un ordinateur (démonstration) :

```bash
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
```

- Site : http://localhost:8080
- Documentation interactive de l'API : http://localhost:4000/api/docs

Ce mode est une **démonstration** : les codes SMS s'affichent à l'écran, les paiements Wave et Orange Money sont simulés et des comptes fictifs sont créés.


**Mise en ligne sur un serveur avec HTTPS** : suivez le guide pas à pas [`DEPLOIEMENT.md`](DEPLOIEMENT.md) (`docker-compose.yml` seul : Caddy + certificat Let's Encrypt automatique, PostgreSQL non exposé, sauvegarde quotidienne).

## Démonstration en ligne sur Render

DakarDrive est publié sur [Render](https://render.com) à partir de la branche `main` : chaque fusion redéploie automatiquement le site (5 à 10 minutes).

- **Blueprint** [`render.yaml`](render.yaml) : une base PostgreSQL 16 (Francfort, réseau privé) et **un seul service web** construit par [`Dockerfile.render`](Dockerfile.render). L'API sert aussi le site compilé (`FRONTEND_DIR`) : une seule adresse, cookie de session sans CORS.
- Secrets générés par Render (rien dans le dépôt) ; migrations et données de démonstration appliquées au démarrage.
- Mode démonstration (`DEMO_INSTANCE=true`) : codes SMS affichés à l'écran, paiements simulés, comptes fictifs.
- Limites de l'offre gratuite : mise en veille après 15 minutes (environ 1 minute pour se réveiller), base gratuite supprimée 30 jours après sa création, photos téléversées perdues à chaque redémarrage.

Guide pas à pas, vérifications et passage en production : [`DEPLOIEMENT-RENDER.md`](DEPLOIEMENT-RENDER.md).

## Démarrage en développement (sans Docker)

Prérequis : Node.js 22.12 ou plus, PostgreSQL 16.

```bash
# 1. API
cd backend
cp .env.example .env          # adaptez DATABASE_URL
npm install
npm run dev                   # migrations + données de démonstration au démarrage

# 2. Site (autre terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

## Comptes de démonstration

Chaque profil se connecte avec son **identifiant** (numéro de téléphone, ou e-mail s'il en a un) et son **mot de passe**. Mot de passe démo commun : `Dakar2026demo` (comptes créés seulement si `SEED_DEMO=true`, jamais en production). La connexion par code SMS reste possible : en mode démonstration, le code s'affiche à l'écran.

Le catalogue de démonstration compte **24 véhicules**, chacun avec une photo ou une illustration de son modèle (citadines dès 17 000 FCFA/jour, berlines, SUV, vans, utilitaires, jusqu'au Land Cruiser 300 à 140 000 FCFA/jour) répartis à Dakar, à l'AIBD, à Saly, sur la Petite Côte, à Thiès et à Saint-Louis, chez 4 particuliers et 5 agences. `backend/seeds/demo.sql` est rejoué à chaque démarrage quand `SEED_DEMO=true` : il ajoute ce qui manque sans rien dupliquer ni écraser.

Un nouvel utilisateur peut aussi **créer son compte** lui-même (onglet « Créer un compte ») : nom, téléphone confirmé par code SMS (un numéro copié-collé depuis les contacts ou WhatsApp est accepté), mot de passe, profil locataire, propriétaire, agence ou chauffeur. Les profils mécanicien et administrateur ne s'obtiennent pas par inscription : un administrateur les attribue dans le back-office (Utilisateurs › rôle).

| Profil | Téléphone | Ce qu'on peut tester |
|---|---|---|
| Administrateur | 77 000 00 01 | Back-office, KYC, cautions, litiges, paramètres, suivi GPS, simulation d'alertes |
| Locataire vérifié | 77 123 45 67 | Recherche, réservation, paiement, états des lieux, avis, litige |
| Agence (Teranga) | 77 540 22 10 | Demandes reçues, véhicules, revenus nets, suivi GPS |
| Propriétaire particulier | 77 600 11 22 | Publication d'un véhicule |
| Mécanicien agréé | 78 210 44 90 | Inspection en 12 points |
| Chauffeur | 76 312 09 45 | Profil chauffeur (identité en cours de vérification) |
| Compte suspendu | 70 912 33 11 | Vérifier le blocage d'un compte sur liste noire (code SMS uniquement) |

## Qualité

```bash
cd backend  && npm run typecheck && npm run lint && npm test && npm run build
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
```

La CI GitHub (`.github/workflows/ci.yml`) exécute ces contrôles à chaque modification, avec une base PostgreSQL, un audit des dépendances et la construction des images Docker.

## Mise en production : points obligatoires

1. `NODE_ENV=production`, secrets forts (`JWT_SECRET` de 32 caractères minimum), `OTP_DEV_MODE=false`, `PAYMENTS_SANDBOX=false`, `DEMO_TOOLS=false`, `SEED_DEMO=false`. L'API refuse de démarrer si un secret manque ou si le mode SMS de démonstration est activé en production.
2. HTTPS obligatoire (fourni par Caddy dans `docker-compose.yml` ou par Render, le cookie de session est alors marqué `Secure`) et `CORS_ORIGINS` limité au domaine public.
3. **À brancher avant le lancement** (non inclus) : passerelle SMS réelle (ex. Orange SMS API) pour l'envoi des codes, contrats marchands Wave Business et Orange Money (URL de notification signée vers `POST /api/v1/payments/webhooks/{provider}`), boîtiers GPS (envoi des positions vers `POST /api/v1/telematics/positions` avec `X-Api-Key`).
4. Faire valider les textes de `docs/legal/` par un avocat inscrit au Barreau du Sénégal et déclarer les traitements à la CDP.
5. Faire relire les traductions wolof par un locuteur natif.
6. Sauvegardes : la base est copiée chaque nuit dans `backups/` (service `db-backup`) ; copiez ce dossier hors du serveur et sauvegardez le volume `uploads`.

## Règles métier appliquées

Voir `docs/regles-metier.md`. En bref : prix calculé par le serveur, acompte de 30 %, solde 48 h avant le départ, commission de 15 à 20 % (17,5 % par défaut) payée par le propriétaire, caution restituée 72 h après le retour sans litige, annulation gratuite jusqu'à 48 h avant le départ, espèces plafonnées à 300 000 FCFA, alerte à l'approche des frontières (Rosso, Karang, Kidira, Kalifourou).
