#!/bin/sh
# Sauvegarde quotidienne de la base PostgreSQL dans ./backups (sur le serveur), à 3 h du matin (heure de Dakar).
# Les fichiers de plus de BACKUP_KEEP_DAYS jours sont supprimés. Copiez régulièrement ./backups hors du serveur.
set -eu
mkdir -p /backups
while true; do
  now=$(date +%H%M)
  # Première sauvegarde au démarrage, puis chaque jour vers 3 h.
  if [ ! -f /backups/.premiere ] || [ "$now" = "0300" ]; then
    f="/backups/dakardrive-$(date +%Y-%m-%d_%H%M).sql.gz"
    if pg_dump --no-owner --clean --if-exists | gzip -9 > "$f.tmp"; then
      mv "$f.tmp" "$f" && touch /backups/.premiere && echo "Sauvegarde : $f"
    else
      rm -f "$f.tmp"; echo "ÉCHEC de la sauvegarde" >&2
    fi
    find /backups -name 'dakardrive-*.sql.gz' -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
  fi
  sleep 60
done
