#!/usr/bin/env bash
# HAWLHAYE — Restore from an encrypted backup
# Usage: ./restore.sh <backup-file.sql.gz.gpg> [--with-uploads]
#   --with-uploads  also decrypt + extract the matching <name>.uploads.tar.gz.gpg
#                   into $UPLOADS_RESTORE_DIR (default ./restored-uploads-<stamp>).
#                   Nothing is overwritten in place; copy the files into the uploads
#                   volumes (uploads/ and public/uploads/) after inspection.
# Example: ./restore.sh /var/backups/hawl/20261029/hawl-20261029T030000Z.sql.gz.gpg

set -euo pipefail

WITH_UPLOADS=0
BACKUP_FILE=""
for arg in "$@"; do
  case "$arg" in
    --with-uploads) WITH_UPLOADS=1 ;;
    -*) echo "Unknown option: $arg" >&2; exit 2 ;;
    *) BACKUP_FILE="$arg" ;;
  esac
done
: "${BACKUP_FILE:?Usage: restore.sh <backup-file.sql.gz.gpg> [--with-uploads]}"
: "${DB_NAME:=hawl}"
: "${DB_HOST:=127.0.0.1}"
: "${DB_PORT:=5432}"
: "${DB_USER:=hawl}"
: "${RESTORE_DB_NAME:=${DB_NAME}_restore_$(date -u +%Y%m%d%H%M%S)}"

export PGPASSWORD="${DB_PASSWORD:?DB_PASSWORD is required}"

log() { echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"; }
fail() { log "FATAL: $*" >&2; exit 1; }

[ -f "$BACKUP_FILE" ] || fail "backup file not found: $BACKUP_FILE"
[ -f "${BACKUP_FILE}.sha256" ] || fail "checksum file not found: ${BACKUP_FILE}.sha256"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# Checksum formats:
#   new: plain text `<sha256>  <basename>` of the ENCRYPTED file (verified before decrypting)
#   old: GPG-encrypted sha256 of the plaintext dump.sql.gz (legacy backups)
verify_encrypted_sha() {
  local f="$1"
  ( cd "$(dirname "$f")" && sha256sum -c "$(basename "$f").sha256" >/dev/null ) \
    || fail "checksum mismatch for $f"
}

if grep -qE '^[0-9a-f]{64}  ' "${BACKUP_FILE}.sha256" 2>/dev/null; then
  log "Verifying SHA256 of encrypted backup"
  verify_encrypted_sha "$BACKUP_FILE"
  log "Checksum OK"
  log "Decrypting backup"
  gpg --batch --yes --decrypt --output "${TMP_DIR}/dump.sql.gz" "$BACKUP_FILE"
else
  log "Legacy checksum format: decrypting checksum + backup"
  gpg --batch --yes --decrypt --output "${TMP_DIR}/dump.sha256" "${BACKUP_FILE}.sha256"
  gpg --batch --yes --decrypt --output "${TMP_DIR}/dump.sql.gz" "$BACKUP_FILE"
  EXPECTED=$(cat "${TMP_DIR}/dump.sha256")
  ACTUAL=$(sha256sum "${TMP_DIR}/dump.sql.gz" | awk '{print $1}')
  if [ "$EXPECTED" != "$ACTUAL" ]; then
    fail "checksum mismatch! expected=$EXPECTED actual=$ACTUAL"
  fi
  log "Checksum OK"
fi

# ── 4. Create a fresh database ───────────────────────────
log "Creating restore database: ${RESTORE_DB_NAME}"
createdb --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" "$RESTORE_DB_NAME" || fail "could not create restore db"

# ── 5. Restore ───────────────────────────────────────────
log "Restoring into ${RESTORE_DB_NAME}"
gunzip -c "${TMP_DIR}/dump.sql.gz" | psql \
  --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" --dbname="$RESTORE_DB_NAME" \
  --single-transaction --set ON_ERROR_STOP=1 > /dev/null

# ── 6. Verify ────────────────────────────────────────────
log "Verifying restore (counting users + tasks)"
USERS=$(psql --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" --dbname="$RESTORE_DB_NAME" -tAc 'SELECT COUNT(*) FROM users')
TASKS=$(psql --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" --dbname="$RESTORE_DB_NAME" -tAc 'SELECT COUNT(*) FROM tasks')
AUDIT=$(psql --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" --dbname="$RESTORE_DB_NAME" -tAc 'SELECT COUNT(*) FROM audit_logs')

log "Restored: ${USERS} users, ${TASKS} tasks, ${AUDIT} audit entries"

if [ "$USERS" -lt 1 ]; then
  fail "restore produced zero users — something is wrong"
fi

if [ "$WITH_UPLOADS" = "1" ]; then
  UPLOADS_FILE="${BACKUP_FILE%.sql.gz.gpg}.uploads.tar.gz.gpg"
  [ -f "$UPLOADS_FILE" ] || fail "uploads backup not found: $UPLOADS_FILE"
  [ -f "${UPLOADS_FILE}.sha256" ] || fail "checksum file not found: ${UPLOADS_FILE}.sha256"
  : "${UPLOADS_RESTORE_DIR:=$PWD/restored-uploads-$(date -u +%Y%m%d%H%M%S)}"
  log "Verifying + extracting uploads into ${UPLOADS_RESTORE_DIR}"
  verify_encrypted_sha "$UPLOADS_FILE"
  mkdir -p "$UPLOADS_RESTORE_DIR"
  gpg --batch --yes --decrypt "$UPLOADS_FILE" | tar -xzf - -C "$UPLOADS_RESTORE_DIR" --no-same-owner
  log "Uploads extracted (uploads/ and public/uploads/). Copy into the app volumes after review."
fi

log "✅ Restore complete."
log "To swap this into production:"
log "    ALTER DATABASE ${DB_NAME} RENAME TO ${DB_NAME}_old;"
log "    ALTER DATABASE ${RESTORE_DB_NAME} RENAME TO ${DB_NAME};"
