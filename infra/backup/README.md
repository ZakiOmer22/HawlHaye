# HAWLHAYE — Database Backups

This folder holds the **server-side** backup scripts (`backup.sh`, `restore.sh`, `verify.sh`: pg_dump + GPG + off-site copy). The application also makes its own backups from **Settings → Backups** (optional AES-256-GCM, `BACKUP_ENCRYPTION_KEY`) and restores them with `scripts/restore-backup.mjs`. Both are described in [`docs/backups.md`](../../docs/backups.md); record every restore in [`docs/restore-tests.md`](../../docs/restore-tests.md).

## One-time server setup

### 1. Install dependencies
```bash
sudo apt update
sudo apt install -y postgresql-client gnupg rclone
```

### 2. Configure
Put these in `/etc/hawl/backup.env` (mode 600, root only): `DB_PASSWORD`, `GPG_RECIPIENT`,
`RCLONE_REMOTE`, optionally `ALERT_WEBHOOK_URL`, `REQUIRE_OFFSITE=1`, `PG_CONTAINER`,
`API_CONTAINER`, `UPLOADS_DIR`.

Import the backup public key (`hawl-backup-pubkey.asc`) on the server. The private key must NOT live there.

## What is backed up

Each run writes to `$BACKUP_DIR/<YYYYMMDD>/`:

| File | Content |
| --- | --- |
| `<host>-<stamp>.sql.gz.gpg` | `pg_dump` streamed through gzip and GPG (no plaintext on disk) |
| `<host>-<stamp>.uploads.tar.gz.gpg` | `uploads/` and `public/uploads/` of the API (via `docker exec <API_CONTAINER> tar`, or `UPLOADS_DIR` on the host) |
| `*.sha256` | sha256 of the encrypted file (`sha256sum -c` format) |

Both files get the same retention (`BACKUP_RETENTION_DAYS`) and are uploaded offsite with rclone.
If the rclone upload fails the script logs `ERROR`, calls `ALERT_WEBHOOK_URL` (if set) and exits 1
(it does not print "Backup succeeded"). `BACKUP_UPLOADS=no` disables the uploads archive.

## Restore

```bash
./restore.sh /var/backups/hawl/20261029/host-20261029T030000Z.sql.gz.gpg
# also restore uploads (extracted to ./restored-uploads-<stamp>, or $UPLOADS_RESTORE_DIR):
./restore.sh /var/backups/hawl/20261029/host-20261029T030000Z.sql.gz.gpg --with-uploads
./verify.sh <restored-db-name>
```
Legacy backups (encrypted checksum of the plaintext dump) are still accepted by `restore.sh`.
Record every restore test in `docs/restore-tests.md`.
