#!/bin/bash
set -euo pipefail

# Automated PostgreSQL backup for all FinBank databases
BACKUP_DIR="${BACKUP_DIR:-./backups/postgres}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-finbank-postgres}"
POSTGRES_USER="${POSTGRES_USER:-finbank_admin}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")

mkdir -p "$BACKUP_DIR"

DATABASES=(
  "fintech_identity"
  "fintech_account"
  "fintech_ledger"
  "fintech_customer"
  "fintech_payment"
  "fintech_card"
  "fintech_loan"
  "fintech_investment"
  "fintech_notification"
)

for db in "${DATABASES[@]}"; do
  OUT_FILE="$BACKUP_DIR/${db}_${TIMESTAMP}.sql.gz"
  echo "Backing up $db -> $OUT_FILE"
  docker exec -t "$CONTAINER_NAME" pg_dump -U "$POSTGRES_USER" -d "$db" --no-owner --no-acl | gzip > "$OUT_FILE"
done

# Prune old backups
find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +"$RETENTION_DAYS" -delete
echo "Backup complete at $(date)."
