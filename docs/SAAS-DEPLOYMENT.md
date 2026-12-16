# HAWLHAYE as a service

## Roles
- **eALIF (provider / super admin)**: org `org_eallif` (`PROVIDER_ORG_ID`) and the eALIF portal via `X-Provider-Key`. Creates, approves, bills, suspends any customer.
- **Customer org** (UoG, Somtel...): manages only its own users, settings, logo, sub-orgs.
- **Sub-org**: child of a customer on BUSINESS+; suspended automatically with its parent.

Why UoG used to see other orgs: it was the "default org", which was also treated as the provider. UoG is now an ordinary customer (slug `uog`).

## Getting in (no free orgs)
`/request-access` -> email confirm -> `PENDING_REVIEW` -> eALIF approves (`POST /api/v1/provider/access-requests/:id/approve {plan, months}`) -> org + administrator created, set-password link emailed on the org's URL.
Abuse controls: strict rate limit, honeypot, disposable-email block, email verification, dedupe, identical responses for known/unknown emails.

## Provider API (`X-Provider-Key: $PROVIDER_API_KEY`, >=32 chars, disabled if unset)
GET `/provider/plans`, `/provider/orgs`, `/provider/payments`, `/provider/access-requests`
POST `/provider/orgs`, `/provider/access-requests/:id/approve|reject`, `/provider/orgs/:id/payments/manual`
PATCH `/provider/orgs/:id` (plan, edition, status, suspendedReason, paidUntil). Suspending revokes live sessions.

## Money
- Card: Stripe Checkout; webhook `POST /api/v1/webhooks/stripe` (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`).
- ZAAD/EVC/eDahab: WaafiPay `API_PURCHASE` (`WAAFI_MERCHANT_UID`, `WAAFI_API_USER_ID`, `WAAFI_API_KEY`, `WAAFI_BASE_URL`). Verify endpoint and fields against your WaafiPay merchant docs and test in their sandbox before going live.
- A payment extends `paidUntil` (idempotent). After `paidUntil + BILLING_GRACE_DAYS` (7) the org is blocked at login and on live sessions; paying restores it.
- Prices are placeholders: `PLAN_PRICE_CENTS` in `apps/api/src/lib/billing.ts`.

## Domains
Recommended: one deployment, wildcard subdomains.
- `uog.hawlhaye.eallif.com`, `somtel.hawlhaye.eallif.com` (Vercel wildcard), API `api.hawlhaye.eallif.com`.
- API: `BASE_DOMAIN=hawlhaye.eallif.com`; web: `NEXT_PUBLIC_BASE_DOMAIN=hawlhaye.eallif.com`. The login page reads the subdomain, skips the workspace step and shows the org's name and logo. Cookies stay host-only on the API host.
- Without those variables it all works on one domain with the workspace-code step.
- Custom domains later (`domain` column + lookup). Separate deployments only for Enterprise tenants needing hard isolation.

## Enforcement
| Resource | How |
|---|---|
| users / offices / sub-orgs | plan limits checked before create (HTTP 402) |
| storage | plan quota checked on each upload |
| data isolation | `orgId` on tenant tables, injected by the Prisma extension |
| access | org status and `paidUntil` on every request and login |
| abuse | rate limits |
| RAM / CPU | NOT enforceable per tenant inside one Node process. Use request-size caps and rate limits; move a heavy tenant to its own container (Enterprise). |

## Go-live
1. Back up the DB, `prisma migrate deploy` (billing tables, `org_eallif`, default org renamed to `uog`).
2. `PROVIDER_ADMIN_EMAIL=... PROVIDER_ADMIN_PASSWORD=... npx tsx apps/api/scripts/create-provider-admin.ts`, then enable 2FA.
3. Set `PROVIDER_API_KEY` and payment variables on the API host.
