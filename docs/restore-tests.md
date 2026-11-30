# Restore test log

Record every restore test (required before go-live and monthly after).

| Date | Backup file | Restored by | Time taken | Data lost | Result |
| --- | --- | --- | --- | --- | --- |

Notes: run `infra/backup/restore.sh <backup>.sql.gz.gpg --with-uploads` so the uploads archive
(`<backup>.uploads.tar.gz.gpg`) is verified and extracted too, and confirm a sample attachment opens.
