#!/bin/bash
set -euo pipefail

# Restore a single FinBank PostgreSQL database from a .sql.gz backup
if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <database_name> <backup_file.sql.gz>"
  exit 1
fi

DB_NAME="$1"
BACKUP_FILE="$2"
CONTAINER_NAME="${POSTGRES_CONTAINER:-finbank-postgres}"
POSTGRES_USER="${POSTGRES_USER:-finbank_admin}"

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "Backup file not found: $BACKUP_FILE"
  exit 1
fi

echo "Restoring $BACKUP_FILE into $DB_NAME..."
gunzip -c "$BACKUP_FILE" | docker exec -i "$CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$DB_NAME"
echo "Restore complete."
