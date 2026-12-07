# API contract (v4.1.0)

Base path `/api/v1`. JSON, cookie session. Every mutation needs the CSRF token header and a matching `Origin`. Errors: `{ "error": "code", "message": "..." }`; validation errors are 400 with `issues`, and the settings endpoint puts the field name in `message`. Request shapes are the Zod schemas in `packages/shared/src/schemas.ts` and each route file. This table is a map; the route files are the source of truth.

"Admin" = Administrator. Rate limits: login, forgot-password, 2FA, uploads and security scans have their own limiters (see `lib/rate-limit.ts`).

## Public / health
| Method | Path | Notes |
| --- | --- | --- |
| GET | /health | Liveness (outside `/api/v1`) |
| GET | /.well-known/security.txt | Security contact |
| POST | /contact | Contact form (rate limited) |
| GET | /help | Help centre content |

## Auth (`/auth`)
| Method | Path | Notes |
| --- | --- | --- |
| POST | /login | Sets session cookie; progressive lockout (max 30 min) |
| POST | /logout | Revokes the session |
| POST | /forgot-password · /reset-password | Per-email limiter, constant-time response |
| POST | /invite/accept | Single-use invite token sets a password |
| POST | /change-password | Re-checks the current password |
| GET | /me | Current user, role, office, page permissions |
| GET/DELETE | /sessions · /sessions/:id | List / revoke own sessions |
| POST | /2fa/setup · /2fa/verify · /2fa/disable · /2fa/authenticate | TOTP (replay-protected) |
| GET/POST | /2fa/backup-codes · /2fa/backup-codes/regenerate | Encrypted backup codes |
| GET/POST | /onboarding · /onboarding/complete | First-run tour |
| POST | /impersonate/:userId · /impersonation/stop | Admin only, audited |
| | /auth/passkeys/... | WebAuthn register / login options and verify, list, delete |

## Users, offices, categories
| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| GET | /users · /users/:id · /users/assignable | by role | |
| POST | /users/invite | Admin, Dean | Sends invite |
| GET/DELETE | /users/invites · /users/invites/:id | Admin, Dean | |
| PATCH | /users/:id · /users/:id/hierarchy | Admin, Dean (hierarchy: Admin, Dean, Deputy) | Role, office, active, reporting line |
| POST | /users/:id/deactivate · reactivate · unlock · reset-link | Admin, Dean | Deactivate revokes sessions |
| GET/POST/PATCH | /offices · /offices/:id · /offices/:id/deactivate | read: any; write: Admin | |
| GET/POST/PATCH | /categories · /categories/:id · /categories/:id/deactivate | read: any; write: Admin | |

## Tasks (`/tasks`)
| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| GET | / · /board | by role | Filters: status, category, office, owner, priority, overdue, q; paginated |
| POST | / | Dean, Deputy | Code `CECIT-YYYY-NNN` generated server-side |
| GET/PATCH/DELETE | /:id | by visibility | Delete: Admin, Dean |
| POST | /:id/assign | leadership (coordinators only where the rule allows) | Owner, priority, due date |
| POST | /:id/transition | by workflow rules | Body `{ to, reason? }` ([workflow](workflow.md)) |
| POST | /:id/delegate · /:id/delegation/:delegationId/respond | owner / delegate | One active delegate |
| GET | /delegations/pending | any | Your pending delegations |
| GET/POST | /:id/comments | by visibility | |
| GET | /:id/events | by visibility | Task history |
| GET/POST | /:id/attachments | by visibility | 10 MB, allow-listed types |
| GET/POST | /:id/attachments/:attachmentId/download · view · signed-url | by visibility | Short-lived signed links |

## Daily reports, search, tickets
| Method | Path | Notes |
| --- | --- | --- |
| GET/PUT | /daily-reports/me | Own report for today |
| GET | /daily-reports | Reports visible to you |
| GET | /search?q= | Max 100 characters |
| GET/POST | /tickets · /tickets/:id · /tickets/:id/reply | PATCH `/tickets/:id` (status): Admin, Dean |

## Notifications (`/notifications`)
| Method | Path | Notes |
| --- | --- | --- |
| GET | / | Latest 30 + `unreadCount` |
| POST | /read-all · /:id/read | Mark read (204). Nothing is deleted |
| GET | /stream | SSE: `notification`, `board-changed` |

## Reports and audit
| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| GET | /reports/summary | Dean, Deputy, Admin, coordinators | Analytics data; supports `from`, `to`, office, category |
| GET | /reports/system | Admin, Dean, Deputy | System report |
| GET | /reports/uptime | Admin, Dean, Deputy | Monitor uptime |
| GET | /reports/export-style | Admin, Dean, Deputy, coordinators | `{ organization, style }` for Excel exports |
| GET | /audit | Admin, Dean, Deputy | Searchable audit trail |
| GET | /audit/verify | Admin, Dean, Deputy | Hash-chain check |
| POST | /audit/reanchor | Admin | After releases that touch the chain |

## Admin (Administrator only)
| Method | Path | Notes |
| --- | --- | --- |
| GET | /admin/system/health | Health, resources, monitors |
| GET | /admin/settings | Settings plus `appConfig` (export look, organization, regional, billing) |
| PUT | /admin/settings | Save. Empty logo/colour allowed; invalid field named in the 400 message |
| POST | /admin/settings/logo | Logo upload |
| GET | /admin/security/areas | Focus areas for the check-up |
| POST | /admin/security/scans | Start a safe self-check; 202 `{id}`. One at a time; 10 per hour |
| GET | /admin/security/scans · /scans/:id | History (last 50) and run detail with live log |
| GET | /admin/security/scans/:id/report.docx | Word report (`?templateId=` optional) |
| GET/POST/PUT/DELETE | /admin/security/templates · /templates/:id | Report templates |
| POST | /admin/security/templates/preview | Sample report for a design |
| GET | /admin/security/backups | Backup health and list |
| POST | /admin/security/backups | Back up now |
| POST | /admin/security/backups/verify | Check a backup is complete |
| GET | /admin/security/backups/:day/:name/download | Download (audited) |
