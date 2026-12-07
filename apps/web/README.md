# @hawl/web

Next.js 16 (App Router, React 18, Tailwind) front end and installable PWA for HAWL.

## Run
```bash
npm run dev:web                 # http://localhost:3000 (from the repo root; the API must be running)
cd apps/web && npm run lint && npx tsc --noEmit
npm run build                   # production build (webpack)
```
`NEXT_PUBLIC_API_URL` points at the API. Requests go through the same-origin proxy so cookies and CSRF work.

## Layout
| Path | Contents |
| --- | --- |
| `app/(app)/` | Signed-in pages: board, my-tasks, delegations, review, dashboard, reports (the **Analytics dashboard**), daily-report, support, help, profile, admin (users, offices, categories, audit, system, **settings**) |
| `app/(app)/admin/{security,backups,billing}` | Redirect stubs to Settings tabs |
| `components/admin/` | Settings panels: `SecurityPanel`, `BackupsPanel`, `OrgPanel`, `ExportDesigner`, `SaasPanel`, `plans.ts`, `appConfig.ts`, report designer |
| `components/layout/` | App shell, navigation, notification bell, command palette |
| `lib/xlsx.ts` | Hand-built `.xlsx` writer (styles, cover sheet, KPI strip, print setup) |
| `lib/exportStyle.ts` | `useXlsxExport()` and the cached export look from `/reports/export-style` |
| `lib/i18n/` | `en.ts` (source of keys), `so.ts`, `ar.ts`: every key must exist in all three |

## Conventions
- Phone first (360 px); every screen needs loading, empty and error states.
- Settings tabs are read from `?tab=` after mount (no `useSearchParams`, so no Suspense boundary is needed).
- Screen-side permissions (`RouteGuard`, Settings → Permissions) only decide what to show; the API is the real gate.
- ESLint fails on unused imports and variables. Run `npm run format` before committing.
