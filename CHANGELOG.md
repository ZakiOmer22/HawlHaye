## 6.1.0 - 2026-12-16

### Added
- Multi-tenant SaaS: organisations, plans and limits, sub-organisations, logos, suspension.
- eALIF provider console: approve access requests, manage orgs, record payments.
- Secure request-access flow (email verification, rate limits) replacing public signup.
- Billing with Stripe Checkout and WaafiPay (ZAAD / EVC); overdue grace and auto-suspend.
- Organisation directory on login (web and mobile) with branded sign-in.
- EDUCATION and BUSINESS editions with en/so/ar vocabulary; per-organisation role names.
- Mobile: live Plans and usage, role names, provider customers, new onboarding, passkeys (installed builds).
- Web: new onboarding dialog, role names editor, passkey association files for the mobile app.

### Changed
- Session length is fixed server-side (SESSION_TTL_HOURS); the per-organisation setting is retired.
- Production Docker images no longer ship npm, npx, corepack or yarn.

### Migrations
- multi_tenancy, saas_billing, rename_uog_to_uoh, role_labels
