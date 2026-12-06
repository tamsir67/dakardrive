# DakarDrive · API (backend)

API REST de la plateforme DakarDrive : Node.js 22, Fastify 5, PostgreSQL 16, TypeScript strict, validation Zod.

- Préfixe : `/api/v1`
- Contrat : [`openapi.yaml`](openapi.yaml) (OpenAPI 3.1), documentation interactive sur `/api/docs`
- Santé : `GET /api/v1/health`

## Démarrer

```bash
cp .env.example .env     # DATABASE_URL vers votre PostgreSQL 16
npm install
npm run dev              # applique les migrations, charge les données de démonstration si SEED_DEMO=true
```

| Script | Rôle |
|---|---|
| `npm run dev` | serveur avec rechargement automatique (port 4000) |
| `npm run build` / `npm start` | compilation vers `dist/` puis démarrage en production |
| `npm run migrate` | applique les migrations (`npm run migrate -- --seed` charge aussi les données de démonstration) |
| `npm test` | 62 tests sur une base dédiée (`TEST_DATABASE_URL`, recréée à chaque exécution) |
| `npm run typecheck` / `npm run lint` | contrôles statiques |

## Organisation du code

```
src/
├── server.ts        démarrage, tâche horaire (libération des cautions, expiration des paiements), arrêt propre
├── app.ts           plugins (CORS, Helmet, limitation de débit, cookies, téléversement), gestion des erreurs
├── config.ts        variables d'environnement (refus de démarrer en production si un secret manque)
├── db/              connexion, transactions, migrations
├── domain/          règles métier pures : prix, statuts de réservation, géorepérage, paramètres
├── lib/             authentification, JWT, mots de passe, validation, sérialisation, services
└── routes/          auth, me, catalog, bookings, payments, operations, gps, admin
```

## Règles d'évolution

- Toute modification du schéma passe par une **nouvelle** migration (`migrations/000N_description.sql`). Une migration déjà appliquée n'est jamais modifiée.
- Toute nouvelle route est ajoutée à `openapi.yaml` (un test échoue sinon).
- Les erreurs renvoient toujours `{ "error": { "code", "message", "details?" } }` avec un message en français lisible par l'utilisateur.

## Variables d'environnement

Voir [`.env.example`](.env.example). En production (`NODE_ENV=production`) : `DATABASE_URL`, `JWT_SECRET` (32 caractères minimum), `PAYMENT_WEBHOOK_SECRET` et `TELEMATICS_API_KEY` sont obligatoires ; `OTP_DEV_MODE=true` est refusé.

## Intégrations externes

| Service | Point d'entrée | État |
|---|---|---|
| Wave, Orange Money, carte | `POST /api/v1/payments/webhooks/{provider}`, en-tête `X-DakarDrive-Signature` (HMAC-SHA256 du corps brut) | Bac à sable intégré ; contrats marchands à signer |
| Boîtiers GPS | `POST /api/v1/telematics/positions`, en-tête `X-Api-Key` | Prêt ; boîtiers à brancher |
| SMS | table `notifications` (journal) | Passerelle SMS à brancher avant production |
