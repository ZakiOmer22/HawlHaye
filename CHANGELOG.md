# Changelog

All notable changes to HAWL. Newest first. Versions follow the root `package.json`.

## 4.1.0 - Security, Settings hub, Analytics and Excel exports (December 2026)

### Security
- Full API, web, database, infrastructure and CI hardening pass (OWASP review; CodeQL alerts #6-#18 fixed).
- Progressive login lockout capped at 30 minutes for every role; per-email forgot-password limiter; constant-time login and password-reset responses (no account enumeration).
- Ticket status changes limited to administrators and the Dean, matching the UI.
- Search query capped at 100 characters.
- All API responses (including 404s and `/health`) are `no-store`; static assets send `nosniff`, Permissions-Policy and CORP.
- Mailer and startup logs no longer print secrets, reset links or message bodies.
- File-type sniffing goes through `lib/safe-file-type.ts` (mitigates the `file-type` advisory).
- `npm audit fix` applied (critical `cross-spawn` cleared). Four moderate transitive advisories remain: `file-type` (mitigated by `safe-file-type.ts`) and `glob`/`minimatch` under `swagger-jsdoc` (see [security testing](docs/security-testing.md)).
- **The built-in security scan can no longer lock anyone out.** Its loopback requests carry a random, in-memory token that the rate limiters skip (`lib/scan-token.ts`); outside callers cannot use it.

### Added
- **Settings hub.** One page, URL-addressable tabs (`/admin/settings?tab=...`): General, Organization & Region, Security, Permissions, System, Excel exports, Security check-up, Backups, Plans & billing. Security check-up and Backups moved here from their own pages; Billing was removed. Old URLs redirect to the matching tab.
- **Permissions tab**: per-role page access with All / None buttons.
- **Organization & Region**: short name, address, phone, website, country and date format, stored in `app_config`.
- **Analytics dashboard** (formerly Reports, nav label "Analytics"): search on every tab; time period including custom dates; office, category and focus (all / blocked / needs review) filters; reset; sortable team workload; extra KPI cards; Excel and CSV export.
- **Excel exports**: real styled `.xlsx` (cover sheet, title banner, KPI strip, striped tables, colour-coded status, frozen header, filters, print setup, RTL). Look is set in Settings → Excel exports (presets, colours, font, size, borders, footer text, live preview, sample download). Used by the Analytics dashboard, Audit log and System health. System health's "Excel" button used to produce a CSV.
- **Plans & billing (SaaS preview)**: plan cards, usage meters (users, offices), tenants preview, billing contact, invoices placeholder. Not enforced; no prices; "Add organization" is disabled. See [SaaS plans](docs/saas-plans.md).
- **Security check-up** (Settings): safe self-check with live log, saved run history (last 50), plain-language explanations, server-setting checks (secret keys, https, demo passwords, two-step login, audit trail, backups).
- **Word report designer**: block-based report (logos, title, text, notes, tables, signatures, page break, every result section), drag to reorder, undo/redo, reusable shared templates, English / Somali / Arabic.
- **Backups** (Settings): Back up now, automatic nightly backup, optional AES-256-GCM (`BACKUP_ENCRYPTION_KEY`), Check and Download (audited). Restore is command-line only (`scripts/restore-backup.mjs`).
- **`npm run security:scan`**: headers, auth, CORS/CSRF, injection, rate limits, ZAP, Nuclei, Semgrep, OSV, Trivy, Gitleaks, Hadolint, `npm audit`, attack simulation, branded Word report.
- **Persistent notifications**: stored in the database, loaded on every page load, marked read on the server, never deleted by opening the bell; live push over SSE.
- New documentation: [docs index](docs/README.md), [architecture](docs/architecture.md), [settings hub](docs/settings.md), [exports](docs/exports.md), [SaaS plans](docs/saas-plans.md), ADRs 0003-0004.

### Changed
- Reports page renamed "Analytics dashboard" (nav "Analytics") so it does not clash with the personal Dashboard.
- Settings save accepts empty logo / colour fields and full URLs of uploaded logos instead of failing with a bare 400, and names the field when something is invalid.
- Docs, README and runbooks rewritten for the above.

### Fixed
- Missing migration for `TwoFactorChallenge.attempts`, `daily_reports.attachmentUrl` and `users.twoFactorLastStep` (production would have lacked these columns).
- Docker API build failed under Prisma 7 (build-time `DATABASE_URL`); weekly security workflow fixed.
- Hydration warning on the command-palette hint; the 404 page now renders inside the app shell.

### Database migrations
`20261203000000_missing_columns`, `20261204000000_notifications`, `20261205000000_security_reports` (report templates and scan runs), `20261206000000_app_config` (organization, regional, export look, plan and billing settings in `system_settings.app_config`).

### Upgrade notes
1. `cd apps/api && npx prisma migrate deploy && npx prisma generate`.
2. Restart the API once so it loads the new code.
3. Set `BACKUP_ENCRYPTION_KEY` (64 hex characters, `openssl rand -hex 32`) and keep a copy somewhere safe.
4. Seeded demo accounts use a demo password: change or delete them before going live (the security check-up reports this).

## Earlier history
Versions before 4.1.0 were not tracked in this file. Highlights: six-stage Kanban workflow with strict server-side rules, six roles with object-level checks, daily reports and reporting lines, delegations, Argon2id + TOTP 2FA + passkeys, hash-chained audit log, offline PWA, help centre and support tickets, Expo mobile client.
