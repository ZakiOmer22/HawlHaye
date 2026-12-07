# Architecture

```text
Browser / PWA ──► Next.js web (Vercel) ──► same-origin /api proxy ──► Express API (Render) ──► PostgreSQL (Neon)
Expo mobile app ───────────────────────────────────────────────────►        │
                                                                            ├─ uploads/ (private, signed URLs)
                                                                            ├─ backups/ (BACKUP_DIR)
                                                                            └─ SMTP, Sentry (optional)
```

## Workspaces
| Path | Role |
| --- | --- |
| `apps/web` | Next.js 16 App Router UI. Pages under `app/(app)/`, shared UI in `components/`, translations in `lib/i18n/` (en, so, ar), Excel builder in `lib/xlsx.ts`. |
| `apps/api` | Express API, one folder per module in `src/modules/`, shared helpers in `src/lib/`, middleware in `src/middleware/`, Prisma schema and migrations in `prisma/`. |
| `apps/mobile` | Expo / React Native client for the same API. |
| `packages/shared` | Zod schemas, roles and the task workflow. Both apps import it so rules live in one place. |
| `infra` | Dockerfiles, Caddy, backup scripts, runbooks. |

## API modules (`/api/v1/...`)
`auth` (login, 2FA, passkeys, sessions, impersonation) · `users` · `offices` · `categories` · `tasks` (board, workflow, comments, attachments, delegations) · `daily-reports` · `audit` · `reports` (summary, system, uptime, export-style) · `search` · `notifications` (incl. SSE stream) · `tickets` · `help` · `contact` · `admin/system` · `admin/settings` · `admin/security` (check-up, templates, backups). Full list: [api-contract.md](api-contract.md).

## Request path and protections
1. Helmet headers, strict CORS (`ALLOWED_ORIGINS`), body size limits, global rate limiter.
2. Session cookie (httpOnly, SameSite) → `requireAuth`; CSRF double-submit token + Origin check on every mutation.
3. `requireRole(...)` per route, then object-level checks (own task / own office). Deny by default.
4. Zod validation of the body and query.
5. Prisma (parameterised queries) and an append-only, hash-chained audit entry for security-relevant actions.
6. Responses are `no-store`; errors go through one handler that never returns stack traces.

## Settings and configuration
- **System settings** live in one row (`system_settings`, id `global`), cached for 10 seconds (`getSystemSettings`, `invalidateSettingsCache`).
- Newer, structured options live in its JSON column `app_config`: organization profile, regional format, Excel export look, plan and billing contact. The Zod schema is `apps/api/src/lib/app-config.ts`; the web mirror is `apps/web/components/admin/appConfig.ts`. See [adr/0003](adr/0003-settings-hub-and-app-config.md).
- **Page permissions per role** are stored as JSON in `pagePermissions` and edited in Settings → Permissions. The server remains the real gate.

## Data model (main tables)
`users`, `offices`, `categories`, `tasks`, `delegations`, `comments`, `attachments`, `task_events`, `audit_logs`, `notifications`, `sessions`, `invites`, `administrator_assignments`, `daily_reports`, `tickets` / `ticket_replies`, `passkeys` / `backup_codes` / `two_factor_challenges`, `password_resets`, `report_templates`, `security_scan_runs`, `system_settings`, `help_categories` / `help_articles`.

## Background work
- Automatic backup when the newest one is older than 24 hours (checked every 30 minutes; `BACKUP_AUTO=false` disables it).
- Notifications are written to the database and pushed to open pages over SSE.
- The in-app security check-up runs in the API process, one at a time, and stores its result.

## What the UI never does
It never starts Docker scanners, scans a URL typed by a user (server-side request risk), or restores a backup. Those stay on the command line.
