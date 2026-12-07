# Restore test log

Record every restore test (required before go-live and monthly after).

| Date | Backup file | Restored by | Time taken | Data lost | Result |
| --- | --- | --- | --- | --- | --- |

Notes: run `infra/backup/restore.sh <backup>.sql.gz.gpg --with-uploads` so the uploads archive
(`<backup>.uploads.tar.gz.gpg`) is verified and extracted too, and confirm a sample attachment opens.

For in-app backups (`.db.json.gz`) record the same details after running `node scripts/restore-backup.mjs <file> --to <empty-db-url> --key <BACKUP_ENCRYPTION_KEY>` against a scratch database and confirming the row counts and a sample login.
