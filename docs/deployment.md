# Deployment

## Environments
| Environment | Web | API | Database |
| --- | --- | --- | --- |
| Local | `npm run dev:web` (3000) | `npm run dev:api` (4000) | Docker Postgres (`infra/docker-compose.dev.yml`) |
| Production | Vercel | Render (Docker, `infra/Dockerfile.api`) | Neon |

## Environment variables
Never commit `.env`. Rotate every secret at go-live.

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` in production (the check-up reports it) |
| `PORT` | no | API port, default 4000 |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `WEB_ORIGIN` | yes | Exact web address (https in production); CSRF compares the Origin header with it |
| `ALLOWED_ORIGINS` | no | Extra CORS origins |
| `SESSION_SECRET`, `CSRF_SECRET`, `AUDIT_CHAIN_SECRET` | yes | 32+ characters each, all different |
| `TWOFA_ENCRYPTION_KEY` | recommended | 32+ characters, encrypts 2FA secrets at rest |
| `TRUST_PROXY` | behind a proxy | Number of proxy hops (Render / Caddy: 1) |
| `SESSION_TTL_HOURS`, `IDLE_TIMEOUT_MINUTES`, `INVITE_TTL_HOURS`, `PASSWORD_RESET_TTL_MINUTES` | no | Session and token lifetimes |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCKOUT_MINUTES` | no | Lockout policy (lockout is capped at 30 minutes) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | for email | Without SMTP, emails are not sent |
| `NEXT_PUBLIC_API_URL` | web | Address of the API |
| `BACKUP_ENCRYPTION_KEY` | recommended | 64 hex characters (`openssl rand -hex 32`); keep a copy somewhere safe |
| `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_AUTO` | no | In-app backups: folder (default `apps/api/backups`), retention (30), automatic nightly backup (true) |
| Sentry DSNs | no | Web and API error tracking |

## Release steps
1. Merge to `main` through a pull request with passing CI.
2. Tag the release: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. Apply migrations: `cd apps/api && npx prisma migrate deploy` (4.1.0 adds `missing_columns`, `notifications`, `security_reports`, `app_config`).
4. Deploy (Vercel and Render deploy from `main`) and restart the API once so it loads the new code.
5. After a release that touches the audit chain: `POST /api/v1/audit/reanchor` (administrator).
6. Smoke test: sign in, open the board, open the bell, open Settings and save once, run a security check-up, `/api/v1/audit/verify` returns OK.
7. Change or delete the seeded demo accounts; never run the seed in production.

## Docker image
`infra/Dockerfile.api` builds with a throwaway `DATABASE_URL` because Prisma 7 loads `prisma.config.ts` even for `prisma generate`. The value is used only for the build command and never reaches the running image.

## Migrations
- Every schema change needs a migration folder in `apps/api/prisma/migrations/`. Do not rely on `prisma db push` outside throwaway databases (CI uses it only for the test database).
- Write additive migrations; use `IF NOT EXISTS` when a column may already exist.
- After pulling, run `npx prisma generate` so the TypeScript client matches the schema.

### Fixing a local database with old migration history
If `prisma migrate dev` reports drift because the database recorded migrations that no longer exist locally, do **not** reset unless you accept losing local data. Non-destructive fix (data is kept):
```sql
DELETE FROM _prisma_migrations
WHERE migration_name NOT IN (
  '20260101000000_baseline',
  '20261124000000_hierarchy_and_daily_reports'
);
```
then run `cd apps/api && npx prisma migrate deploy`. Or reset (demo data only): `npx prisma migrate reset`.

## Rollback
See `infra/runbooks/rollback.md`. Database restore: `infra/runbooks/restore.md` and [Backups](backups.md).
