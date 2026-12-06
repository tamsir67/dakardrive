# Mettre DakarDrive en ligne sur Render

Render (render.com) héberge DakarDrive à partir de ce dépôt GitHub, sans serveur à administrer.
Le fichier [`render.yaml`](render.yaml) décrit tout : il suffit de le « lancer » une fois.

```
Internet ──HTTPS──▶ dakardrive (service web : API Node.js + site React, même adresse)
                       └──▶ dakardrive-db (PostgreSQL 16, réseau privé Render)
```

Le site et l'API sont servis par **un seul service** ([`Dockerfile.render`](Dockerfile.render)) :
une seule adresse, le cookie de connexion fonctionne sans réglage, et l'offre gratuite suffit.
Le `docker-compose.yml` (Caddy sur un VPS, voir [DEPLOIEMENT.md](DEPLOIEMENT.md)) reste la solution de production complète.

## 1. Lancer le Blueprint (10 minutes, une seule fois)

1. Créez un compte sur <https://dashboard.render.com/register> avec **« GitHub »** (le plus simple).
2. Dans le tableau de bord : **New +** → **Blueprint**.
3. **Connect GitHub** si demandé, et autorisez au moins le dépôt `tamsir67/dakardrive`.
4. Choisissez le dépôt `dakardrive`, branche `main`. Render lit `render.yaml` et affiche :
   une base `dakardrive-db` (Free) et un service web `dakardrive` (Free).
5. Donnez un nom au Blueprint (ex. `DakarDrive`) puis cliquez **Deploy Blueprint** (ou **Apply**).
6. Attendez la fin du premier déploiement (5 à 10 minutes : construction du site et de l'API,
   puis création des tables et chargement des données de démonstration). Le service passe à **Live**.
7. L'adresse publique s'affiche en haut de la page du service, par exemple
   `https://dakardrive.onrender.com` (Render ajoute un suffixe si le nom est déjà pris).

Les secrets (`JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `TELEMATICS_API_KEY`) sont générés par Render
et ne figurent jamais dans le dépôt. L'origine autorisée de l'API est l'adresse Render du service
(`RENDER_EXTERNAL_URL`) ; avec un nom de domaine à vous, ajoutez `CORS_ORIGINS=https://votre-domaine.sn`.

## 2. Vérifier

- `https://<votre-adresse>/api/v1/health` doit répondre `{"status":"ok","database":"up",…}`.
- Sur le site, connectez-vous avec un compte de démonstration, mot de passe `Dakar2026demo` :
  locataire `77 123 45 67`, agence `77 540 22 10`, admin `77 000 00 01`, mécanicien `78 210 44 90`.
- L'inscription fonctionne : le code SMS s'affiche à l'écran (aucun SMS n'est envoyé).

## 3. Mises à jour

Chaque fusion sur `main` redéploie automatiquement (`autoDeploy: true`). Les nouvelles migrations
`backend/migrations/000N_*.sql` s'appliquent au démarrage. Un redéploiement manuel se fait par
**Manual Deploy → Deploy latest commit**.

## Limites de l'offre gratuite (à connaître)

| Limite | Effet pour DakarDrive |
|---|---|
| **Mise en veille** après 15 min sans visite | La première visite suivante attend environ 1 minute. |
| **Base gratuite supprimée** 30 jours après sa création (+ 14 jours de grâce) | Passer la base sur un plan payant avant l'échéance pour garder les données. |
| **Pas de disque persistant** | Les photos téléversées (états des lieux, KYC) sont perdues à chaque redémarrage ou déploiement. |
| **512 Mo de mémoire, 0,1 processeur** | Suffisant pour une démonstration, pas pour du trafic réel. |
| **750 heures gratuites par mois** | Un service allumé en permanence les consomme presque toutes. |

## Avant d'accueillir de vrais clients

Ce Blueprint est une **démonstration**. Pour la production :

1. Passer le service web et la base sur des plans payants, ajouter un disque persistant monté sur `/app/uploads`
   (ou un stockage objet), et activer les sauvegardes de la base.
2. Dans **Environment**, mettre `DEMO_INSTANCE`, `OTP_DEV_MODE`, `PAYMENTS_SANDBOX`, `DEMO_TOOLS` et `SEED_DEMO` à `false`,
   après avoir branché une vraie passerelle SMS et les comptes marchands Wave / Orange Money.
3. Supprimer ou désactiver les comptes de démonstration (mot de passe connu publiquement).
4. Ajouter le nom de domaine (Settings → Custom Domains) et `CORS_ORIGINS`.
5. Facultatif : `VITE_GOOGLE_MAPS_API_KEY` et `VITE_GOOGLE_MAPS_MAP_ID` pour la carte Google, puis redéployer.
