<div align="center">
  <h1>⚡ HAWL (HAWLHAYE)</h1>
  <p><strong>CECIT College Task Management System · University of Hargeisa</strong></p>
  <p><em>Assign. Track. Review. Achieve.</em></p>

  [![CI](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/ci.yml/badge.svg)](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/ci.yml)
  [![Security Scan](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/weekly-security.yml/badge.svg)](https://github.com/ZakiOmer22/HawlHaye/actions/workflows/weekly-security.yml)
  [![Vercel Deployment](https://img.shields.io/badge/Vercel-Deployed-success?logo=vercel)](https://cecit.edu.so)
  [![License](https://img.shields.io/badge/License-Proprietary-red.svg)](#)
</div>

---

## Overview

**HAWL** is a secure, mobile-first Kanban system built for the University of Hargeisa (CECIT). It digitizes the college's workflows with a six-stage task lifecycle, multi-level leadership approval and enterprise-grade auditability. Whether a Dean assigns a task to a coordinator or a Lab Technician updates progress, everything stays visible and accountable.

> **Version 4.1.0** · security-hardened (OWASP review, CodeQL, ZAP, Nuclei, Semgrep) · see the [CHANGELOG](CHANGELOG.md).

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
| **Settings hub** | General, Organization & Region, Security, Permissions, System, Excel exports, Security check-up, Backups, Plans & billing ([details](docs/settings.md)). |
| **Security check-up** | A safe self-check from the UI with plain-language fixes and a Word report you design with blocks. |
| **Backups** | One-click and nightly backups, optional AES-256-GCM, check and download; restore from the command line only ([details](docs/backups.md)). |
| **SaaS preview** | Plan cards, usage meters, tenants preview and billing contact; not enforced yet ([details](docs/saas-plans.md)). |
| **Enterprise security** | Argon2id, TOTP 2FA, passkeys, encrypted backup codes, CSRF + Origin check, nonce CSP, hash-chained audit log, signed attachment URLs, capped progressive lockout. |
| **Offline PWA** | Installable on iOS and Android with an offline banner. |
| **Support & help** | In-app tickets, help centre, contact form. |
| **Languages** | English, Somali, Arabic. |
| **Sentry** | Error tracking for web and API through a tunnel route. |

---

## Tech stack

- **Web**: Next.js 16 (App Router), React 18, Tailwind CSS, Lucide icons.
- **API**: Node.js 22, Express, TypeScript, Zod 4.
- **Database**: PostgreSQL through Prisma 7 (`@prisma/adapter-pg`; client generated into `apps/api/src/generated/prisma`).
- **Security**: Argon2id, otplib, SimpleWebAuthn, Helmet, express-rate-limit, DOMPurify, Sentry.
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

**Prerequisites:** Node.js 22+, npm 10+, Docker Desktop (for local PostgreSQL and the command-line security scanners).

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

Required secrets: `SESSION_SECRET`, `CSRF_SECRET`, `AUDIT_CHAIN_SECRET` (each 32+ characters and different). Optional: SMTP, Sentry DSNs, `BACKUP_ENCRYPTION_KEY`. Full list in [Deployment](docs/deployment.md#environment-variables). Use `npx prisma migrate dev` only when creating a new migration.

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

---

## Security model

Zero-trust, server-side: deny by default, RBAC plus object-level checks, hash-chained audit log (`/audit/verify` detects tampering), nonce-based CSP, HSTS, strict CORS, fail-closed CSRF, `no-store` API responses, encrypted backups, and continuous testing (CodeQL, Gitleaks, Trivy, Dependabot, weekly scans and the local suite). See [SECURITY.md](SECURITY.md), [security testing](docs/security-testing.md) and the [risk assessment](docs/risk-assessment.md).

---

## Documentation

Start at the **[documentation index](docs/README.md)**. Quick links: [API contract](docs/api-contract.md) · [Permissions](docs/permissions.md) · [Workflow](docs/workflow.md) · [Settings hub](docs/settings.md) · [Exports](docs/exports.md) · [SaaS plans](docs/saas-plans.md) · [Backups](docs/backups.md) · [Deployment](docs/deployment.md) · [Incident response](docs/incident-response.md) · [Changelog](CHANGELOG.md).

---

<div align="center">
  <p>Built with ❤️ by the HAWL Team at the University of Hargeisa.</p>
</div>
