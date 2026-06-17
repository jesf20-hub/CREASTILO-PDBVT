#!/bin/bash
DB_NAME="${1:-erp_abarrotes}"
DB_USER="${2:-erp_user}"
DB_PASS="${3:-erp_password}"
BACKUP_DIR="${4:-./backend/backups}"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
FILENAME="backup_${TIMESTAMP}.sql"

mkdir -p "$BACKUP_DIR"

PGPASSWORD="$DB_PASS" pg_dump -U "$DB_USER" -d "$DB_NAME" -F c -f "${BACKUP_DIR}/${FILENAME}"

if [ $? -eq 0 ]; then
    echo "Backup creado: ${BACKUP_DIR}/${FILENAME}"
    find "$BACKUP_DIR" -name "*.sql" -type f -mtime +30 -delete
else
    echo "Error al crear backup"
    exit 1
fi
