# Permission matrix (v4.1.0)

| Capability | Dean | Deputy | Fac. Coord. | Labs Coord. | Admin | Lab Tech |
| --- | --- | --- | --- | --- | --- | --- |
| Create task (into Unassigned) | Yes | Yes | No | No | No | No |
| Assign accountable owner | Yes | Yes | No | No | No | No |
| Delegate within an owned task | Yes | Yes | Own | Own | Own | No |
| Update progress, mark Blocked | Yes | Yes | Own | Own | Own | Delegated |
| Submit for Review | Yes | Yes | Own | Own | Own | To owner |
| Accept or return from Review | Yes | Yes | No | No | No | No |
| See all tasks | Yes | Yes | Office | Office | Read | Own |
| Weekly Review dashboard | Yes | Yes | Office | Office | Read | No |
| Analytics dashboard (filters, Excel/CSV export) | Yes | Yes | Default off (switchable) | Default off (switchable) | Yes | No |
| Manage users, roles, offices | Yes | Yes | No | No | Yes | No |
| Change a support ticket's status | Yes | No | No | No | Yes | No |
| View audit log, export it | Yes | Yes | No | No | Yes | No |
| Settings hub (all tabs), System health | No | No | No | No | Yes | No |
| Security check-up, report templates, Backups | No | No | No | No | Yes | No |
| Plans & billing (preview) | No | No | No | No | Yes | No |
| Own notifications (read, mark read) | Yes | Yes | Yes | Yes | Yes | Yes |

"Own" = tasks where the person is the owner. "Delegated" = tasks delegated to them. "Office" = their own office.

## Task creation
`TASK_CREATOR_ROLES` is Dean and Deputy (`packages/shared/src/roles.ts`, mirrored in `apps/web/lib/permissions.ts`). The switch `COORDINATORS_CAN_ASSIGN` (currently `false`) is the Dean's decision on whether coordinators may also assign inside their own reporting line.

## Page access (Settings → Permissions)
The administrator can switch pages on or off per role: Board, My Tasks, Delegations, Review Queue, Dashboard, Analytics dashboard, Users, Offices, Categories, Audit Log, Support. Defaults are in `settings.routes.ts` and `RouteGuard.tsx`. This is a screen-side control; the API still checks the role on every request. Administrators always have access; Settings and System health are administrator-only.

## API role gates worth knowing
| Route | Roles |
| --- | --- |
| `/admin/settings`, `/admin/security`, `/admin/system` | Administrator |
| `/reports/export-style` | Administrator, Dean, Deputy, Faculty/Labs Coordinator |
| `/reports/system`, `/reports/uptime`, `/audit` | Administrator, Dean, Deputy |
| `/tickets/:id` (change status) | Administrator, Dean |

Source of truth is the code (`packages/shared/src/roles.ts` and the route middleware); update this table when either changes.
