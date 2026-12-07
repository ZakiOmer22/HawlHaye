# ADR 0003: Settings hub and the `app_config` JSON column

Status: Accepted (December 2026).

**Context:** Security check-up, Backups and Billing each had their own admin page, and new options (organization profile, Excel look, plan details) kept needing columns and migrations.

**Decision:** One Settings page with URL-addressable tabs; the three old pages redirect to their tab and the Billing page was removed. New structured options go into one JSON column, `system_settings.app_config`, validated by a Zod schema on the server (`apps/api/src/lib/app-config.ts`) and normalised on the client (`components/admin/appConfig.ts`). Defaults are filled by the schema (`.prefault({})` in Zod 4), so old rows and partial saves are safe.

**Why:** fewer navigation entries, one Save, and new options without a migration each time. Core security switches (2FA, lockout, maintenance) stay as typed columns because other code reads them directly.

**Consequences:** `app_config` must stay backwards compatible (only add fields with defaults). Plan limits are not enforced; real multi-tenancy needs a separate design ([saas-plans.md](../saas-plans.md)).
