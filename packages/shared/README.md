# @hawl/shared

Code shared by the API, web app and mobile app, so rules live in one place.

| File | Contents |
| --- | --- |
| `src/roles.ts` | The six roles, labels, `TASK_CREATOR_ROLES`, `TASK_ASSIGNER_ROLES` and the `COORDINATORS_CAN_ASSIGN` switch (mirror it in `apps/web/lib/permissions.ts`) |
| `src/status.ts` | Task statuses and priorities |
| `src/workflow.ts` | The transition table (tested in `workflow.test.ts`); mirrored in [`docs/workflow.md`](../../docs/workflow.md) |
| `src/schemas.ts` | Zod request schemas |

Build with `npm run build -w @hawl/shared` (the root `dev`, `build`, `typecheck` and `test` scripts do this first).
