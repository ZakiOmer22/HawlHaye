<div align="center">
  <img src="apps/web/public/logo.png" alt="HAWLHAYE logo" width="110" />
  <h1>HAWL (HAWLHAYE)</h1>
  <p><strong>Multi-tenant task management for institutions and businesses</strong></p>
  <p><em>Assign. Track. Review. Achieve.</em></p>
  <p>Built for CECIT, University of Hargeisa. Operated as a SaaS by the eALIF team.</p>

  [![CI](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/ci.yml/badge.svg)](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/ci.yml)
  [![Security Scan](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/weekly-security.yml/badge.svg)](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/weekly-security.yml)
  [![Vercel Deployment](https://img.shields.io/badge/Vercel-Deployed-success?logo=vercel)](https://cecit.edu.so)
  [![Version](https://img.shields.io/badge/version-6.1.0-blue.svg)](CHANGELOG.md)
  [![License](https://img.shields.io/badge/License-Proprietary-red.svg)](#)
</div>

---

## Contents

[Open the app](#open-the-app) · [Screenshots](#screenshots) · [Overview](#overview) · [How the SaaS works](#how-the-saas-works) · [Core features](#core-features) · [Tech stack](#tech-stack) · [Monorepo structure](#monorepo-structure) · [Local setup](#local-setup) · [Scripts](#scripts) · [CI and weekly checks](#ci-and-weekly-checks) · [Security model](#security-model) · [Documentation](#documentation)

---

## Open the app

| What | Where | Notes |
| :--- | :--- | :--- |
| Web app (Vercel) | https://cecit.edu.so | Choose your organisation, then sign in |
| Request access | https://hawlhaye.eallif.com/request-access | New organisations apply here. There is no public self-signup |
| Mobile app | `cd apps/mobile && npx expo start` | Expo Go covers everything except passkeys, which need an EAS build |
| API (Render) | `<your-render-url>/health` | Health probe for `apps/api` |
| Database | Neon PostgreSQL | Migrations: `npx prisma migrate deploy` |
| Deployment guide | [docs/SAAS-DEPLOYMENT.md](docs/SAAS-DEPLOYMENT.md) | Env vars, domains, billing, go-live checklist |

---

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/login.png" alt="Organisation sign-in" /><br /><sub>Organisation picker and branded sign-in</sub></td>
    <td align="center"><img src="docs/screenshots/dashboard.png" alt="Dashboard" /><br /><sub>Dashboard and KPIs</sub></td>
    <td align="center"><img src="docs/screenshots/board.png" alt="Kanban board" /><br /><sub>Six-stage Kanban board</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/mobile.png" alt="Mobile app" /><br /><sub>Mobile app</sub></td>
    <td align="center"><img src="docs/screenshots/plans.png" alt="Plans and billing" /><br /><sub>Plans, usage and billing</sub></td>
    <td align="center"><img src="docs/screenshots/provider.png" alt="Provider console" /><br /><sub>Provider console (eALIF)</sub></td>
  </tr>
</table>

---

## Overview

**HAWL** is a secure, mobile-first Kanban system. It started as the University of Hargeisa (CECIT) workflow tool and now runs as a multi-tenant SaaS for universities and businesses. It digitizes workflows with a six-stage task lifecycle, multi-level leadership approval and enterprise-grade auditability. Whether a Dean assigns a task to a coordinator or a Lab Technician updates progress, everything stays visible and accountable.

> **Version 6.1.0** · security-hardened (OWASP review, CodeQL, ZAP, Nuclei, Semgrep) · see the [CHANGELOG](CHANGELOG.md).

---

## How the SaaS works

One deployment serves many organisations (tenants). Every row of tenant data carries an `orgId` and the API enforces it on every query, so one organisation can never read another's data.

```mermaid
flowchart LR
  A[Organisation applies<br/>request-access] --> B[Verifies email]
  B --> C[eALIF provider reviews]
  C -->|approve| D[Org and admin created<br/>welcome email]
  D --> E[Admin signs in<br/>chooses a plan]
  E --> F[Pays by card<br/>or ZAAD / WaafiPay]
  F --> G[Plan active until paidUntil]
  G -->|overdue plus 7 days| H[Auto-suspended]
  H -->|payment| G
```

| Concept | How it works |
| :--- | :--- |
| Provider | The eALIF organisation (`org_eallif`). Its administrators manage every customer org, approve access requests, record payments and suspend non-payers. |
| Tenants | Each customer org has its own users, offices, categories, tasks, logo and role names. Parent orgs can create sub-organisations on premium plans. |
| Plans | FREE, STARTER, BUSINESS, ENTERPRISE. Limits on users, offices, storage and sub-orgs are enforced by the API (HTTP 402 when exceeded). |
| Editions | EDUCATION keeps Dean / Faculty / Labs wording. BUSINESS uses Director / Department / Operations. Any org can also rename roles (display only; permissions are unchanged). |
| Sign-in | Pick your organisation from the list, then sign in with password, 2FA or a passkey. Session length is fixed server-side. |
| Billing | Stripe Checkout (card) and WaafiPay (ZAAD / EVC). Payments are idempotent and webhooks are signature-verified. |
| Languages | English, Somali and Arabic, with edition-aware wording in all three. |

---

## Core features

| Area | What you get |
| :--- | :--- |
| **Kanban board** | Six strict stages (Unassigned → Assigned → In Progress → Blocked → Review → Completed); drag-and-drop on desktop, tap-to-move on phones. |
| **Roles** | Dean, Deputy, Faculty Coordinator, Labs Coordinator, Administrator, Lab Technician, all enforced on the server ([matrix](docs/permissions.md)). |
| **Approval flow** | Work in `Review` is accepted or returned only by the Dean or Deputy. |
| **Daily reports** | Coordinators report daily; reporting lines decide who sees what. |
| **Notifications** | Saved in the database, pushed live over SSE, kept until read. |
| **Analytics dashboard** | Search, date range (incl. custom), office / category / focus filters, sortable workload, KPIs, Excel and CSV export. |
| **Excel exports** | Styled `.xlsx` workbooks (cover sheet, banner, KPIs, striped tables, status colours) with a look you design in Settings ([details](docs/exports.md)). |
| **Settings hub** | General, Organization & Region, Security, Permissions, System, Excel exports, Security check-up, Backups, Plans & billing, Role names ([details](docs/settings.md)). |
| **Security check-up** | A safe self-check from the UI with plain-language fixes and a Word report you design with blocks. |
| **Backups** | One-click and nightly backups, optional AES-256-GCM, check and download; restore from the command line only ([details](docs/backups.md)). |
| **Plans and billing** | Live plan, usage meters against real limits, sub-organisations, and card or ZAAD payment ([details](docs/saas-plans.md), [deployment](docs/SAAS-DEPLOYMENT.md)). |
| **Mobile app** | Expo / React Native client with the same roles, board, settings, billing and onboarding, plus passkey sign-in on installed builds. |
| **Enterprise security** | Argon2id, TOTP 2FA, passkeys, encrypted backup codes, CSRF + Origin check, nonce CSP, hash-chained audit log, signed attachment URLs, capped progressive lockout. |
| **Offline PWA** | Installable on iOS and Android with an offline banner. |
| **Support & help** | In-app tickets, help centre, contact form. |
| **Languages** | English, Somali, Arabic. |
| **Sentry** | Error tracking for web and API through a tunnel route. |

---

## Tech stack

- **Web**: Next.js 16 (App Router), React 18, Tailwind CSS, Lucide icons.
- **Mobile**: Expo SDK 58, React Native.
- **API**: Node.js 22, Express, TypeScript, Zod 4.
- **Database**: PostgreSQL through Prisma 7 (`@prisma/adapter-pg`; client generated into `apps/api/src/generated/prisma`).
- **Security**: Argon2id, otplib, SimpleWebAuthn, Helmet, express-rate-limit, DOMPurify, Sentry.
- **Payments**: Stripe Checkout, WaafiPay (ZAAD / EVC).
- **Infrastructure**: Vercel (web), Render (API), Neon (database), Docker, Caddy, GitHub Actions.

Architecture overview: [docs/architecture.md](docs/architecture.md).

---

## Monorepo structure

```text
hawl/
├── apps/
│   ├── web/        Next.js frontend (mobile-first PWA)       → apps/web/README.md
│   ├── api/        Express API, Prisma schema and migrations  → apps/api/README.md
│   └── mobile/     React Native / Expo client                 → apps/mobile/README.md
├── packages/
│   └── shared/     Shared Zod schemas, roles, workflow rules  → packages/shared/README.md
├── infra/          Dockerfiles, Caddy, backup scripts, runbooks → infra/backup/README.md
├── scripts/        security-scan.mjs, restore-backup.mjs
└── docs/           Architecture, security, runbooks, policies → docs/README.md
```

---

## Local setup

**Prerequisites:** Node.js 22 (the repo pins `22.x`), npm 10+, Docker Desktop (for local PostgreSQL and the command-line security scanners).

```bash
git clone https://github.com/ZakiOmer22/HawlHaye.git
cd HawlHaye
npm install
cp .env.example .env          # set DATABASE_URL, WEB_ORIGIN and the 32+ character secrets
docker compose -f infra/docker-compose.dev.yml up -d
cd apps/api
npx prisma migrate deploy
npx prisma generate
npx prisma db seed            # demo accounts, one per role. Never seed production.
cd ../..
npm run dev:api               # http://localhost:4000
npm run dev:web               # http://localhost:3000
```

Required secrets: `SESSION_SECRET`, `CSRF_SECRET`, `AUDIT_CHAIN_SECRET` (each 32+ characters and different). Optional: SMTP, Sentry DSNs, `BACKUP_ENCRYPTION_KEY`. SaaS: `PROVIDER_API_KEY`, `PROVIDER_ORG_ID`, `STRIPE_*`, `WAAFI_*`. Full list in [Deployment](docs/deployment.md#environment-variables). Use `npx prisma migrate dev` only when creating a new migration.

To run the mobile app: `cd apps/mobile && npx expo start`.

---

## Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev:api` / `dev:web` | Start the API (4000) / web app (3000) |
| `npm run build` | Build every workspace |
| `npm run lint` · `typecheck` · `test` | ESLint · TypeScript · Vitest |
| `npm run format` / `format:check` | Prettier |
| `npm run security:scan` | Local security suite and Word report ([docs](docs/security-testing.md)) |
| `npm run security:scan -- --attack` | Adds the attack simulation and ZAP active scan |
| `node scripts/restore-backup.mjs` | Restore an app backup into an empty database ([docs](docs/backups.md)) |

Before opening a pull request: `npm run format && npm run lint && npm run typecheck && npm test && npm run build`.

Tenancy and billing tests need a database: set `TENANCY_TEST=1` and a `DATABASE_URL`, then run `npx vitest run`.

---

## CI and weekly checks

Two GitHub Actions workflows keep `main` healthy. Both are shown as badges at the top of this file.

```mermaid
flowchart LR
  P[Push or pull request] --> CI[CI workflow]
  CI -->|green| M[Merge to main]
  M --> D1[Vercel deploys web]
  M --> D2[Render deploys API]
  W[Every Monday 03:00 UTC<br/>or manual run] --> S[Weekly Security Scan]
  S --> R[Report and artifacts]
```

| Workflow | When it runs | What it does |
| :--- | :--- | :--- |
| [CI](.github/workflows/ci.yml) | Every push and pull request | Installs dependencies, then runs format check, lint, typecheck, tests and the build. A red CI blocks the change. |
| [Weekly Security Scan](.github/workflows/weekly-security.yml) | Mondays 03:00 UTC, and on demand (**Actions → Weekly Security Scan → Run workflow**) | Production dependency audit (`npm audit`, high and above, reported without failing), a CycloneDX **SBOM** uploaded as an artifact for 180 days, builds both Docker images, then **Trivy** scans the API and web images. |

How the weekly scan decides pass or fail:

- **Dependency audit**: informational. It reports high and critical advisories but does not fail the run.
- **SBOM**: `sbom-weekly-<run id>` is attached to every run (software bill of materials).
- **Trivy**: fails the run on any fixable HIGH or CRITICAL finding in either image. Unfixed findings are ignored.
- **Runtime images are minimal**: the production images run only `node`. npm, npx, corepack and yarn are removed from the runtime stage, which also removes their bundled dependencies from the scan.
- Continuous tooling around it: CodeQL, Gitleaks and Dependabot, plus the local suite (`npm run security:scan`).

If a weekly run fails: open the run, read the Trivy table (library, installed version, fixed version), bump that package or the base image, push, then re-run the workflow manually.

---

## Security model

Zero-trust, server-side: deny by default, RBAC plus object-level checks, tenant isolation on every query, hash-chained audit log (`/audit/verify` detects tampering), nonce-based CSP, HSTS, strict CORS, fail-closed CSRF, `no-store` API responses, encrypted backups, and continuous testing (CodeQL, Gitleaks, Trivy, Dependabot, weekly scans and the local suite). See [SECURITY.md](SECURITY.md), [security testing](docs/security-testing.md) and the [risk assessment](docs/risk-assessment.md).

---

## Documentation

Start at the **[documentation index](docs/README.md)**. Quick links: [API contract](docs/api-contract.md) · [Permissions](docs/permissions.md) · [Workflow](docs/workflow.md) · [Settings hub](docs/settings.md) · [Exports](docs/exports.md) · [SaaS plans](docs/saas-plans.md) · [SaaS deployment](docs/SAAS-DEPLOYMENT.md) · [Backups](docs/backups.md) · [Deployment](docs/deployment.md) · [Incident response](docs/incident-response.md) · [Changelog](CHANGELOG.md).

---

<div align="center">
  <p>Built by the HAWL Team at the University of Hargeisa, and operated by eALIF Team.</p>
</div>
