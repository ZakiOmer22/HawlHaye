# HAWL — Incident Response Plan

**Objective:** Contain and recover from a security incident while preserving evidence and communicating effectively.

## 1. Detection
- Alerts from the `AuditLog` (e.g. `auth.login_locked` for several accounts, `security.scan_started` that nobody recognises).
- Unusual patterns in Pino logs (spike in `401`, `403` or `429`).
- Weekly security workflow, CodeQL or Dependabot alerts.
- Failed `/audit/verify` (possible tampering) or a stale backup shown in **Settings → Backups** or **Settings → Security check-up**.
- User reports of suspicious activity.

## 2. Triage & Severity (first 30 minutes)
- **Critical:** unauthorized database access, evidence of data exfiltration, audit chain broken.
- **High:** one or more privileged accounts compromised.
- **Medium:** repeated brute-force attempts against one account.
- **Low:** isolated failed logins.

## 3. Containment
- **Compromised account:** deactivate via `POST /api/v1/users/:id/deactivate` (revokes all sessions); force a reset through the invite flow.
- **Compromised server:** snapshot the host for forensics, then isolate the API and DB from the network. Do not destroy evidence.
- **Leaked secret:** rotate `SESSION_SECRET`, `CSRF_SECRET`, `AUDIT_CHAIN_SECRET`, SMTP and DB credentials; redeploy; run `POST /audit/reanchor` afterwards.

- **Lost or suspect backup key:** generate a new `BACKUP_ENCRYPTION_KEY`, make a fresh backup immediately, and keep the old key until old backups expire.
- **Suspect settings change:** review `admin.settings_updated` entries in the audit log (Settings → System / Security) and restore the previous values.

## 4. Eradication & Recovery
- Find the root cause from the `AuditLog` and server logs.
- Patch, then restore from the last known-good backup: `infra/backup/restore.sh` for server backups, `node scripts/restore-backup.mjs` for in-app backups (see `docs/backups.md`). Restores are never started from the web UI.
- Verify with `prisma/sql/tests/security_tests.sql`, a Settings → Security check-up run, `npm run security:scan`, and `/audit/verify`.

## 5. Post-Incident Review
- Document timeline, impact, root cause, lessons learned.
- Update `docs/risk-assessment.md`, `docs/security-checklist.md` and add a regression test.
