# Mettre DakarDrive en ligne

Ce guide part de zéro : un serveur loué, un nom de domaine, et à la fin le site en HTTPS sur `https://votre-domaine.sn`. Comptez environ une heure la première fois. Aucune connaissance de Docker n'est nécessaire : copiez les commandes une par une.

## Ce qui sera installé

```
Internet ──HTTPS──▶ Caddy  (certificat HTTPS gratuit Let's Encrypt, renouvelé seul)
                     └──▶ frontend  (nginx : site web + relais /api)
                             └──▶ backend  (API Node.js)  ──▶  db  (PostgreSQL 16)
                     db-backup : copie de la base chaque nuit à 3 h (14 jours conservés)
```

Tout tourne dans des conteneurs Docker décrits par `docker-compose.yml`. Seuls les ports 80 et 443 sont ouverts sur Internet : la base de données et l'API ne sont pas accessibles de l'extérieur.

## 1. Choisir un hébergeur

Il faut un serveur virtuel (VPS) Linux avec **2 processeurs, 4 Go de mémoire et 40 Go de disque**. C'est suffisant pour plusieurs milliers d'utilisateurs par mois.

| | Recommandation | Pourquoi | Prix indicatif |
|---|---|---|---|
| **Premier choix** | **OVHcloud VPS** (centre de données en France : Gravelines, Strasbourg ou Roubaix) | Entreprise française, site et support en français, factures en euros, bonne latence depuis Dakar (les câbles sous-marins arrivent en Europe de l'Ouest), conforme au RGPD | environ 5 à 8 € HT / mois |
| Alternative moins chère | **Hetzner Cloud** (Allemagne ou Finlande), offre « CX » 2 vCPU / 4 Go | Très bon rapport qualité-prix, interface simple | environ 4 à 6 € / mois |

Les prix changent souvent (Hetzner a augmenté ses tarifs en 2026) : vérifiez le prix du jour sur [ovhcloud.com/fr/vps](https://www.ovhcloud.com/fr/vps/) et [hetzner.com/cloud](https://www.hetzner.com/cloud/). Les deux acceptent la carte Visa ou Mastercard.

Au moment de la commande, choisissez le système **Ubuntu 24.04 LTS**. Vous recevez par e-mail l'**adresse IP** du serveur et un accès `root` (mot de passe ou clé SSH).

> **Données personnelles (loi n° 2008-12).** Héberger les données de clients sénégalais hors du Sénégal est un transfert de données : déclarez le traitement et l'hébergeur auprès de la **CDP** (Commission de protection des données personnelles) avant l'ouverture. L'Union européenne offre un niveau de protection reconnu, ce qui simplifie la démarche. Faites valider par votre avocat.

## 2. Nom de domaine

1. Achetez le domaine (par exemple `dakardrive.sn` auprès d'un bureau d'enregistrement agréé par le NIC Sénégal, ou un `.com` chez OVHcloud).
2. Dans la zone DNS du domaine, créez deux enregistrements :

| Type | Nom | Valeur |
|---|---|---|
| A | `@` (le domaine seul) | adresse IP du serveur |
| A | `www` | adresse IP du serveur |

La propagation prend de quelques minutes à quelques heures. Vérifiez avec `ping dakardrive.sn` : l'adresse IP du serveur doit s'afficher.

## 3. Préparer le serveur (une seule fois)

Connectez-vous depuis votre ordinateur (Terminal sur Mac ou Linux, PowerShell sur Windows) :

```bash
ssh root@ADRESSE_IP_DU_SERVEUR
```

Puis, sur le serveur :

```bash
# Mises à jour de sécurité, y compris automatiques à l'avenir
apt update && apt -y upgrade && apt -y install unattended-upgrades git ufw

# Pare-feu : seuls SSH (22), HTTP (80) et HTTPS (443) sont ouverts
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable

# Docker (script officiel)
curl -fsSL https://get.docker.com | sh
docker --version && docker compose version
```

## 4. Copier le projet sur le serveur

**Avec GitHub** (recommandé, pour les mises à jour) :

```bash
cd /opt && git clone https://github.com/VOTRE-COMPTE/dakardrive.git && cd dakardrive
```

**Sans GitHub** : depuis votre ordinateur, envoyez le zip puis décompressez-le sur le serveur :

```bash
scp dakardrive-v1.1.zip root@ADRESSE_IP_DU_SERVEUR:/opt/
# puis sur le serveur :
apt -y install unzip && cd /opt && unzip dakardrive-v1.1.zip && cd dakardrive
```

## 5. Remplir les variables d'environnement

```bash
sh scripts/generer-secrets.sh   # crée .env avec 4 secrets aléatoires forts
nano .env                        # complétez DOMAIN et ACME_EMAIL, puis Ctrl+O, Entrée, Ctrl+X
```

| Variable | À remplir | Exemple |
|---|---|---|
| `DOMAIN` | Votre domaine, sans `https://` ni `www` | `dakardrive.sn` |
| `ACME_EMAIL` | E-mail qui reçoit les alertes du certificat HTTPS | `contact@dakardrive.sn` |
| `POSTGRES_PASSWORD` | Généré par le script | (48 caractères aléatoires) |
| `JWT_SECRET` | Généré par le script, 32 caractères minimum | (48 caractères aléatoires) |
| `PAYMENT_WEBHOOK_SECRET` | Généré ; à communiquer à Wave / Orange Money / la passerelle carte pour signer leurs notifications | |
| `TELEMATICS_API_KEY` | Généré ; à communiquer au fournisseur des boîtiers GPS | |
| `BACKEND_NODE_ENV`, `OTP_DEV_MODE`, `PAYMENTS_SANDBOX`, `DEMO_TOOLS`, `SEED_DEMO` | Mode de fonctionnement (voir ci-dessous) | `production`, `false`… |
| `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAPS_MAP_ID` | Facultatif : carte Google sur la page GPS | |

**Mode démonstration ou production réelle ?**

- **Production réelle** (valeurs par défaut) : `BACKEND_NODE_ENV=production` et les quatre autres à `false`. Il faut alors une passerelle SMS et des comptes marchands Wave / Orange Money branchés (voir « Avant l'ouverture au public »), sinon personne ne peut recevoir de code de connexion.
- **Démonstration publique** (présenter le site à des partenaires avant d'avoir les contrats SMS et paiement) : `BACKEND_NODE_ENV=development`, `OTP_DEV_MODE=true`, `PAYMENTS_SANDBOX=true`, `DEMO_TOOLS=true`, `SEED_DEMO=true`. Les codes s'affichent à l'écran et aucun argent ne circule. Repassez en production réelle avant d'accepter de vrais clients, sur une base vide (voir § 9).

## 6. Lancer le site

```bash
docker compose up -d --build
```

La première construction prend 3 à 5 minutes. Ensuite :

```bash
docker compose ps                 # les 5 services doivent être « running » (backend et db « healthy »)
docker compose logs -f caddy      # attendre « certificate obtained successfully », puis Ctrl+C
```

Ouvrez `https://votre-domaine.sn` : le cadenas HTTPS doit apparaître. La documentation de l'API est sur `https://votre-domaine.sn/api/docs`.

## 7. Créer le premier administrateur

Connectez-vous une fois sur le site avec votre numéro de téléphone, complétez votre profil, puis sur le serveur :

```bash
docker compose exec db psql -U dakardrive -c "UPDATE users SET role = 'admin', kyc_status = 'verified' WHERE phone_e164 = '+221770000000';"
```

(remplacez par votre numéro au format `+221…`). Déconnectez-vous et reconnectez-vous : l'onglet « Back-office » apparaît.

## 8. Mettre à jour le site

```bash
cd /opt/dakardrive
git pull                         # ou : envoyez et décompressez le nouveau zip
docker compose up -d --build     # reconstruit et redémarre sans perte de données
```

Les migrations de la base s'appliquent toutes seules au démarrage de l'API.

## 9. Sauvegardes et restauration

- Une copie de la base est créée au démarrage puis chaque nuit à 3 h dans `/opt/dakardrive/backups/` (14 jours conservés, réglable avec `BACKUP_KEEP_DAYS`).
- **Copiez régulièrement ce dossier hors du serveur** (sur votre ordinateur, `scp -r root@IP:/opt/dakardrive/backups ./`, ou dans un stockage en ligne). Activez aussi l'option « sauvegarde automatique » de l'hébergeur (quelques euros par mois).
- Les photos téléversées sont dans le volume Docker `dakardrive_uploads` ; la sauvegarde de l'hébergeur les couvre.

Restaurer une sauvegarde (écrase la base actuelle) :

```bash
gunzip -c backups/dakardrive-AAAA-MM-JJ_HHMM.sql.gz | docker compose exec -T db psql -U dakardrive -d dakardrive
```

Repartir d'une base vide (par exemple après une démonstration) : `docker compose down`, puis `docker volume rm dakardrive_db-data dakardrive_uploads`, puis `docker compose up -d`.

## 10. Surveillance

- État de l'API : `https://votre-domaine.sn/api/v1/health` doit répondre `"status":"ok"`. Branchez cette adresse sur un service de surveillance gratuit (UptimeRobot, Better Stack…) pour recevoir un SMS ou un e-mail en cas de panne.
- Journaux : `docker compose logs --tail 100 backend` (ils sont limités à 50 Mo par service).
- Espace disque : `df -h` (gardez au moins 20 % libres).

## Avant l'ouverture au public

Le site fonctionne de bout en bout, mais ces branchements externes restent à faire (voir `README.md`) :

1. **Passerelle SMS** pour les codes de connexion (Orange SMS API, ou un agrégateur sénégalais) : à brancher dans `backend/src/lib/support.ts` (fonction `notify`).
2. **Comptes marchands Wave Business et Orange Money**, puis passage de `PAYMENTS_SANDBOX` à `false`. Donnez-leur l'adresse de notification `https://votre-domaine.sn/api/v1/payments/webhooks/wave` (ou `orange_money`, `card`) et le secret `PAYMENT_WEBHOOK_SECRET`.
3. **Boîtiers GPS** : le fournisseur envoie les positions à `https://votre-domaine.sn/api/v1/telematics/positions` avec la clé `TELEMATICS_API_KEY`.
4. **Déclaration à la CDP** et validation des documents juridiques (`docs/legal/`) par un avocat sénégalais.

## Essayer sur un ordinateur (sans domaine)

Avec Docker Desktop installé :

```bash
cp .env.example .env        # les valeurs d'exemple suffisent pour un essai local
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
```

Site : <http://localhost:8080> (mode démonstration, comptes fictifs listés dans `README.md`).

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| Pas de cadenas, erreur de certificat | Le domaine ne pointe pas encore vers le serveur, ou ports 80/443 fermés | Vérifiez le DNS (`ping`), le pare-feu (`ufw status`), puis `docker compose restart caddy` |
| `Définissez … dans .env` au lancement | Variable obligatoire vide | Complétez `.env` |
| Le backend redémarre en boucle | Secret trop court ou `OTP_DEV_MODE=true` avec `BACKEND_NODE_ENV=production` | `docker compose logs backend` affiche la variable en cause |
| « Origine non autorisée » à la connexion | Le site est ouvert depuis une autre adresse que `DOMAIN` (par exemple `www.`) | Ajoutez-la à `CORS_ORIGINS` dans `.env`, puis `docker compose up -d` |
| Page « service momentanément indisponible » | L'API redémarre ou la base est arrêtée | `docker compose ps`, puis `docker compose up -d` |
