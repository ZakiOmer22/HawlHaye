# Backups

## What happens
1. **Nightly**, a cron job on the server runs `infra/backup/backup.sh`.
2. It streams `pg_dump` through gzip into GPG, so no plaintext dump touches disk, and archives the API `uploads/` the same way.
3. Each file gets a `.sha256` and a retention period (`BACKUP_RETENTION_DAYS`, default 30).
4. Files are copied off-site with `rclone`. If the copy fails, the script logs `ERROR`, calls `ALERT_WEBHOOK_URL`, and exits non-zero.
5. Files are encrypted with the team **public** key (`hawl-backup-pubkey.asc`). The private key is never on the server.

## In the app (Settings → Backups tab)
Administrators can press **Back up now** at any time. The app also makes one automatically when the newest backup is older than 24 hours (checked every 30 minutes while the API runs; switch off with `BACKUP_AUTO=false`).
- Copies go to `BACKUP_DIR` (default `apps/api/backups`) as `<YYYYMMDD>/hawl-<stamp>.db.json.gz` plus an uploads archive, and old days are removed after `BACKUP_RETENTION_DAYS` (default 30).
- Set `BACKUP_ENCRYPTION_KEY` (64 hex characters, e.g. `openssl rand -hex 32`) to encrypt them with AES-256-GCM. **Keep a copy of the key somewhere safe: without it a backup cannot be opened.** The page warns while no key is set.
- The page also lists the server's own GPG backups from `backup.sh`, lets you **Check** a copy is complete and **Download** it (downloads are written to the audit log), and shows the log. Everything is translated (English, Somali, Arabic).
- Restoring is never done from the web page. Every backup, check and download is written to the audit log.

## Restoring
App backups (`.db.json.gz`) are restored with a script into an **empty, already migrated** database; it refuses to touch a database that has data:
```bash
node scripts/restore-backup.mjs <file> --to postgres://user:pass@host/newdb --key <BACKUP_ENCRYPTION_KEY>
```
Server backups from `backup.sh` (`.gpg`). Restores are command-line only and never started from the web UI:
```bash
./infra/backup/restore.sh /var/backups/hawl/<YYYYMMDD>/<host>-<stamp>.sql.gz.gpg --with-uploads
./infra/backup/verify.sh <restored-db-name>
```
Test a restore before go-live and monthly after, and log it in [restore-tests.md](restore-tests.md).

## Server setup
See `infra/backup/README.md` (packages, `/etc/hawl/backup.env`, key import, cron).
