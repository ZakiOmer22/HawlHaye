# @hawl/api

Express + TypeScript REST API for HAWL, with Prisma 7 on PostgreSQL.

## Run
```bash
# from the repo root
npm run dev:api                 # http://localhost:4000 (builds @hawl/shared first)
cd apps/api
npx prisma migrate deploy       # apply migrations
npx prisma generate             # regenerate the client after schema or migration changes
npx prisma db seed              # demo accounts: never in production
npm run typecheck && npm run lint
```
Tests run from the repo root: `npm test`.

## Layout
| Path | Contents |
| --- | --- |
| `src/modules/<name>/routes.ts` | One folder per area: auth, users, offices, categories, tasks, daily-reports, audit, reports, search, notifications, tickets, help, contact, admin (`settings`, `security`, `system`) |
| `src/lib/` | `audit` (hash chain), `backup`, `app-config`, `security-scan`, `security-report`, `scan-token`, `rate-limit`, `mailer`, `safe-file-type`, `secret-box`, `twofa` and more |
| `src/middleware/` | auth, CSRF, RBAC, settings cache, maintenance, upload guards, error handler |
| `prisma/` | `schema.prisma`, `migrations/`, `sql/` (least-privilege roles, append-only triggers), `seed.ts` |
| `src/generated/prisma` | Generated client (git-ignored) |

## Conventions
- Every endpoint: authenticate → `requireRole` → object-level check → Zod validation. Deny by default.
- New admin option: add it to `lib/app-config.ts` with a default (no migration needed), mirror it in `apps/web/components/admin/appConfig.ts`.
- Any schema change needs a migration folder. Never rely on `db push`.
- Security scan traffic is exempt from rate limits through `lib/scan-token.ts`; do not add other bypasses.

API reference: [`docs/api-contract.md`](../../docs/api-contract.md). Environment variables: [`docs/deployment.md`](../../docs/deployment.md#environment-variables).
