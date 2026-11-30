#!/usr/bin/env bash
# HAWLHAYE — Nightly encrypted backup (database + uploads)
# Works on both Docker (local/dev/staging) and native Postgres (production).
#
# Dumps are streamed pg_dump | gzip | gpg straight into the encrypted file:
# no plaintext dump ever touches disk.
#
# Outputs (per run, in $BACKUP_DIR/<YYYYMMDD>/):
#   <host>-<stamp>.sql.gz.gpg             encrypted DB dump
#   <host>-<stamp>.sql.gz.gpg.sha256      sha256 of the ENCRYPTED file (plain text, sha256sum -c format)
#   <host>-<stamp>.uploads.tar.gz.gpg     encrypted uploads archive (+ .sha256)
#
# Optional env: ALERT_WEBHOOK_URL (JSON POST {"text": "..."} on failure),
#               REQUIRE_OFFSITE=1 (fail if rclone is not installed),
#               BACKUP_UPLOADS=auto|yes|no, UPLOADS_DIR (host path) or API_CONTAINER.

set -euo pipefail

: "${BACKUP_DIR:=/var/backups/hawl}"
: "${BACKUP_RETENTION_DAYS:=30}"
: "${GPG_RECIPIENT:=backup@cecit.edu.so}"
: "${RCLONE_REMOTE:=hawl-backup}"
: "${DB_NAME:=hawl}"
: "${DB_HOST:=127.0.0.1}"
: "${DB_PORT:=5432}"
: "${DB_USER:=hawl}"
: "${PG_CONTAINER:=infra-db-1}"
: "${API_CONTAINER:=infra-api-1}"
: "${BACKUP_UPLOADS:=auto}"
: "${UPLOADS_DIR:=}"
: "${REQUIRE_OFFSITE:=0}"
: "${ALERT_WEBHOOK_URL:=}"

# PGPASSWORD is inherited from the environment by pg_dump / `docker exec -e PGPASSWORD`
# (never passed as a command-line value, so it is not visible in the process list).
export PGPASSWORD="${DB_PASSWORD:?DB_PASSWORD is required}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DATE_ONLY="$(date -u +%Y%m%d)"
HOSTNAME_SHORT="$(hostname -s 2>/dev/null || echo hawl)"
WORK_DIR="${BACKUP_DIR}/${DATE_ONLY}"

umask 077
mkdir -p "$WORK_DIR"
chmod 700 "$WORK_DIR" 2>/dev/null || true

DUMP_FILE="${WORK_DIR}/${HOSTNAME_SHORT}-${STAMP}.sql.gz.gpg"
UPLOADS_FILE="${WORK_DIR}/${HOSTNAME_SHORT}-${STAMP}.uploads.tar.gz.gpg"
LOG_FILE="${BACKUP_DIR}/backup.log"

log() { echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*" | tee -a "$LOG_FILE"; }

alert() {
  [ -n "$ALERT_WEBHOOK_URL" ] || return 0
  local msg payload
  msg="$(printf '%s' "$*" | tr -d '"\\' | tr '\n' ' ')"
  payload="{\"text\": \"[hawl-backup@${HOSTNAME_SHORT}] ${msg}\"}"
  # URL via stdin config so it does not appear in the process list
  printf 'url = "%s"\n' "$ALERT_WEBHOOK_URL" \
    | curl -fsS -m 15 -K - -H 'Content-Type: application/json' -d "$payload" >/dev/null 2>&1 || true
}

cleanup_partial() { rm -f "${DUMP_FILE}.partial" "${UPLOADS_FILE}.partial"; }
fail() { log "ERROR: $*" >&2; cleanup_partial; alert "FAILED: $*"; exit 1; }
trap 'fail "backup failed at line $LINENO"' ERR

# Encrypt stdin to $1 (atomic: written as .partial, renamed on success)
encrypt_to() {
  gpg --batch --yes --trust-model always --recipient "$GPG_RECIPIENT" \
    --output "${1}.partial" --encrypt
  mv "${1}.partial" "$1"
}

# sha256 of the encrypted file, in `sha256sum -c` format
write_sha() {
  ( cd "$(dirname "$1")" && sha256sum "$(basename "$1")" > "$(basename "$1").sha256" )
}

fsize() { stat -c%s "$1" 2>/dev/null || stat -f%z "$1"; }

# ── Detect environment ────────────────────────────────────
USE_DOCKER=0
if ! command -v pg_dump >/dev/null 2>&1; then
  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "^${PG_CONTAINER}$"; then
    USE_DOCKER=1
    log "pg_dump not on host; using docker container: ${PG_CONTAINER}"
  else
    fail "pg_dump not installed and container '${PG_CONTAINER}' not running"
  fi
else
  log "Using local pg_dump"
fi

log "Starting backup of ${DB_USER}@${DB_HOST}:${DB_PORT}/${DB_NAME}"

# ── 1. Dump -> gzip -> gpg (streamed; pipefail catches a failing pg_dump) ──
if [ "$USE_DOCKER" = "1" ]; then
  docker exec -e PGPASSWORD "$PG_CONTAINER" \
    pg_dump -U "$DB_USER" -d "$DB_NAME" --no-owner --no-acl --clean --if-exists \
    | gzip -9 | encrypt_to "$DUMP_FILE"
else
  pg_dump --host="$DB_HOST" --port="$DB_PORT" --username="$DB_USER" --dbname="$DB_NAME" \
    --no-owner --no-acl --clean --if-exists \
    | gzip -9 | encrypt_to "$DUMP_FILE"
fi

DUMP_SIZE="$(fsize "$DUMP_FILE")"
if [ "$DUMP_SIZE" -lt 1024 ]; then
  rm -f "$DUMP_FILE"
  fail "dump is suspiciously small (${DUMP_SIZE} bytes). Aborting."
fi
write_sha "$DUMP_FILE"
log "Encrypted DB backup written: ${DUMP_FILE} ($(numfmt --to=iec "$DUMP_SIZE" 2>/dev/null || echo "${DUMP_SIZE} bytes"))"

# ── 2. Uploads (tar | gzip | gpg) ─────────────────────────
HAVE_UPLOADS=0
if [ "$BACKUP_UPLOADS" != "no" ]; then
  if [ -n "$UPLOADS_DIR" ] && [ -d "$UPLOADS_DIR" ]; then
    # UPLOADS_DIR = the api working dir containing uploads/ and public/uploads/
    tar -C "$UPLOADS_DIR" -cf - uploads public/uploads 2>/dev/null | gzip -9 | encrypt_to "$UPLOADS_FILE"
    HAVE_UPLOADS=1
  elif command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "^${API_CONTAINER}$"; then
    docker exec "$API_CONTAINER" tar -C /repo/apps/api -cf - uploads public/uploads \
      | gzip -9 | encrypt_to "$UPLOADS_FILE"
    HAVE_UPLOADS=1
  elif [ "$BACKUP_UPLOADS" = "yes" ]; then
    fail "BACKUP_UPLOADS=yes but neither UPLOADS_DIR nor container '${API_CONTAINER}' is available"
  else
    log "WARN: uploads source not found (set UPLOADS_DIR or API_CONTAINER); skipping uploads backup"
  fi
fi
if [ "$HAVE_UPLOADS" = "1" ]; then
  write_sha "$UPLOADS_FILE"
  log "Encrypted uploads backup written: ${UPLOADS_FILE} ($(fsize "$UPLOADS_FILE") bytes)"
fi

# ── 3. Offsite upload (failure => non-zero exit) ──────────
OFFSITE_FAILED=0
if command -v rclone >/dev/null 2>&1; then
  log "Uploading to rclone remote: ${RCLONE_REMOTE}"
  UPLOAD_LIST=("$DUMP_FILE" "${DUMP_FILE}.sha256")
  if [ "$HAVE_UPLOADS" = "1" ]; then UPLOAD_LIST+=("$UPLOADS_FILE" "${UPLOADS_FILE}.sha256"); fi
  for f in "${UPLOAD_LIST[@]}"; do
    if ! rclone copy "$f" "${RCLONE_REMOTE}:hawl-db/${DATE_ONLY}/" --immutable; then
      log "ERROR: rclone upload failed for $(basename "$f")" >&2
      OFFSITE_FAILED=1
    fi
  done
  if [ "$OFFSITE_FAILED" = "0" ]; then log "Offsite upload complete"; fi
elif [ "$REQUIRE_OFFSITE" = "1" ]; then
  fail "rclone not installed and REQUIRE_OFFSITE=1"
else
  log "WARN: rclone not installed — skipping offsite upload"
fi

# ── 4. Prune ─────────────────────────────────────────────
log "Pruning local backups older than ${BACKUP_RETENTION_DAYS} days"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d \
  -name "20[0-9][0-9][0-9][0-9][0-9][0-9]" \
  -mtime +"$BACKUP_RETENTION_DAYS" -exec rm -rf {} + 2>/dev/null || true

if [ "$OFFSITE_FAILED" = "1" ]; then
  fail "local backup written but OFFSITE UPLOAD FAILED: $(basename "$DUMP_FILE")"
fi

log "Backup succeeded: $(basename "$DUMP_FILE")"
