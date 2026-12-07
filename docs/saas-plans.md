# Plans, tenants and billing (preview)

**Status: preview.** Settings → Plans & billing shows what the SaaS version will look like. **Nothing is enforced, no payment is taken and the numbers are illustrative.**

## What exists today
- **Plan cards** for Free, Standard, Pro and Institution (`apps/web/components/admin/plans.ts` is the editable draft catalogue: users, offices, storage, tenants, audit retention, features).
- **Usage meters** that compare your real counts (`/users`, `/offices`) with the selected plan.
- **Tenants preview**: a table with the current organization; "Add organization" is disabled.
- **Billing contact**: name, email, address, tax id, billing cycle (monthly / yearly), saved in `app_config.billing`.
- **Invoices**: placeholder.

## Not built yet
Per-tenant data isolation, tenant creation, plan limits (blocking at the limit), prices, payment provider, invoices, and tenant-aware roles. These need design decisions first; see [adr/0003](adr/0003-settings-hub-and-app-config.md).

## Suggested order for the real SaaS work
1. Tenant model (`tenant_id` on every table) and a migration plan.
2. Tenant-scoped authentication and row-level checks.
3. Plan limits enforced on the server (users, offices, storage).
4. Billing provider and invoices.
5. Tenant management UI (replaces the preview table).
