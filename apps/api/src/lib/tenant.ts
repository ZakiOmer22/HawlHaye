// Multi-tenancy context. requireAuth runs every authenticated request inside tenantStore.run({ orgId }),
// and the Prisma client extension in ./prisma.ts adds `orgId` to every query on tenant-owned models.
import { AsyncLocalStorage } from "node:async_hooks";

export type TenantContext = { orgId: string };

export const tenantStore = new AsyncLocalStorage<TenantContext>();

/** Organization of the current request, or undefined outside an authenticated request. */
export function currentOrgId(): string | undefined {
  return tenantStore.getStore()?.orgId;
}

/** Like currentOrgId() but throws: use where a missing tenant must never fall through to "all orgs". */
export function requireOrgId(): string {
  const id = currentOrgId();
  if (!id) throw new Error("No tenant context: this code must run inside an authenticated request");
  return id;
}

/** Runs fn as the given organization (background jobs, tests, signup). */
/** `fn` must be async and `await` its Prisma calls: Prisma queries are lazy and only run when awaited. */
export function runAsTenant<T>(orgId: string, fn: () => Promise<T>): Promise<T> {
  return tenantStore.run({ orgId }, fn);
}
