#!/bin/sh
# Crée le fichier .env à partir de .env.example en remplaçant chaque « change-moi… » par un secret aléatoire fort.
# Usage : sh scripts/generer-secrets.sh   (à lancer une seule fois, dans le dossier du projet)
set -eu
cd "$(dirname "$0")/.."
if [ -f .env ]; then echo ".env existe déjà : rien n'est modifié." >&2; exit 1; fi
cp .env.example .env
for var in POSTGRES_PASSWORD JWT_SECRET PAYMENT_WEBHOOK_SECRET TELEMATICS_API_KEY; do
  secret=$(openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48)
  sed -i.bak "s|^$var=.*|$var=$secret|" .env
done
rm -f .env.bak
chmod 600 .env
echo "Fichier .env créé avec des secrets aléatoires. Renseignez maintenant DOMAIN et ACME_EMAIL : nano .env"
