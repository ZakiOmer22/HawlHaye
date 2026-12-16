import { prisma, prismaUnscoped } from "../lib/prisma";
import { currentOrgId } from "../lib/tenant";

type SettingsRow = NonNullable<Awaited<ReturnType<typeof prisma.systemSettings.findFirst>>>;
const cache = new Map<string, { data: SettingsRow; expiresAt: number }>();
export const DEFAULT_ORG_ID = "org_default";

/** Settings for an org. Defaults to the request's tenant; pre-auth callers fall back to the default org. */
export async function getSystemSettings(orgId?: string): Promise<SettingsRow> {
  const id = orgId ?? currentOrgId() ?? DEFAULT_ORG_ID;
  const hit = cache.get(id);
  const now = Date.now();
  if (hit && hit.expiresAt > now) return hit.data;

  let settings = await prismaUnscoped.systemSettings.findUnique({ where: { orgId: id } });
  if (!settings) {
    settings = await prismaUnscoped.systemSettings.create({
      data: { id: `settings_${id}`, orgId: id },
    });
  }
  cache.set(id, { data: settings, expiresAt: now + 10_000 });
  return settings;
}

export function invalidateSettingsCache(orgId?: string) {
  if (orgId) cache.delete(orgId);
  else cache.clear();
}

// ── MAINTENANCE MODE ENFORCEMENT ──────────────────────────────
