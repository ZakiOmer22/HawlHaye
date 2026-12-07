# HAWL — Risk Assessment & Treatment Plan

**Version:** 2.1 (v4.1.0) | **Owner:** Zacki Omer | **Review Cadence:** Quarterly

| Risk | Likelihood | Impact | Score (L x I) | Mitigation | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Brute-force attack on user accounts** | High | High | **Critical** | Progressive account lockout (5m, 15m, then 30m cap for every role, so an attacker cannot lock someone out for hours). Login and per-email forgot-password rate limits. Constant-time login and reset responses (no enumeration). | `auth/routes.ts`, `lib/rate-limit.ts`, `AuditLog` |
| **Account takeover (stolen password)** | Medium | High | **High** | TOTP 2FA (secrets encrypted at rest, replay-protected), Passkeys, encrypted backup codes, 2FA enforced for leadership. | `auth/`, `lib/backup-codes.ts` |
| **Unauthorized access to sensitive data (IDOR)** | Medium | High | **High** | RBAC on every endpoint and object-level checks. Least-privilege DB roles (`hawl_app`, active after `apps/api/prisma/sql/01-03`). IDOR checks in `npm run security:scan -- --attack`. | `middleware/rbac.ts`, `service.ts` |
| **CSRF / cross-site requests** | Medium | High | **High** | Fail-closed CSRF double-submit token plus Origin check; strict CORS. | `middleware/csrf.ts` |
| **XSS / HTML injection** | Medium | High | **High** | React encoding, DOMPurify `SafeHtml`, URL allow-listing, nonce-based CSP. | `lib/safe-url.ts`, `proxy.ts` |
| **History or audit trail tampering** | Low | High | **Medium** | Hash-chained audit log (`/audit/verify`); database `REVOKE UPDATE, DELETE` and append-only triggers once `04_audit_append_only_trigger.sql` is run. | `lib/audit.ts`, `apps/api/prisma/sql/` |
| **Data loss / ransomware** | Low | Critical | **High** | Nightly GPG-encrypted backups (database and uploads), off-site copy, restore tests, backup health, checks and audited downloads in Settings → Backups, optional AES-256-GCM (`BACKUP_ENCRYPTION_KEY`). | `infra/backup/`, `docs/backups.md` |
| **Vulnerable dependencies / supply chain** | Medium | High | **High** | Lockfile, Dependabot, `npm audit`, OSV and Trivy scans, SBOM, weekly scan, CodeQL, Gitleaks. | `.github/workflows/` |
| **DDoS / L7 flood** | Medium | Medium | **Medium** | Cloudflare proxy; API rate limits in `app.ts`. | `Caddyfile`, `app.ts` |
| **Malicious file upload** | Low | Medium | **Low** | MIME allow-list, content sniffing, 10MB limit, random names, private storage, signed URLs. | `tasks/routes.ts` |
| **SQL injection** | Very Low | High | **Low** | Prisma parameterised queries; injection payloads in the scan suite. | `lib/prisma.ts` |
| **Secret leakage** | Low | High | **Medium** | Pino redaction, no secrets in logs or emails, Gitleaks in CI and in the scan suite. | `lib/logger.ts`, `lib/mailer.ts` |
| **Administrator locked out by the built-in security scan** | Low | Medium | **Low** | Scan requests carry an in-memory loopback token that rate limiters skip; test in `lib/rate-limit.test.ts` ([ADR 0004](adr/0004-scan-token-for-rate-limits.md)). | `lib/scan-token.ts` |
| **Lost backup encryption key** | Low | High | **Medium** | Key must be stored outside the server (operational step); security check-up warns while no key is set. | `docs/backups.md` |
| **Misconfigured settings or page permissions** | Medium | Medium | **Medium** | Admin-only Settings, server validation of every field, audit entries, API role checks independent of page permissions. | `admin/settings.routes.ts` |
| **Schema drift (columns without migrations)** | Medium | High | **High** | Every schema change needs a migration; `prisma migrate deploy` in release steps. | `docs/deployment.md` |

**Review Action:** Re-assess after any major feature change or security incident. Last full review: December 2026 (v4.1.0).
