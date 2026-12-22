import type { AccessConfig, FeatureKey, Permission } from "@hawl/shared";
import { featureOn, isPermission, FEATURE_KEYS, ROLES, roleCan } from "@hawl/shared";
import type { Role } from "@hawl/shared";
import { prismaUnscoped } from "./prisma";

const TTL_MS = 15_000;
const cache = new Map<string, { at: number; cfg: AccessConfig }>();

/** Keep only well-formed entries, so a damaged JSON value can never grant or block anything by accident. */
export function cleanAccess(raw: unknown): AccessConfig {
  const out: AccessConfig = { overrides: {}, features: {} };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const ov = (r.overrides ?? {}) as Record<string, Record<string, unknown>>;
  for (const role of ROLES) {
    const row = ov[role];
    if (!row || typeof row !== "object") continue;
    for (const [k, v] of Object.entries(row)) {
      if (isPermission(k) && typeof v === "boolean") (out.overrides![role] ??= {})[k] = v;
    }
  }
  const ft = (r.features ?? {}) as Record<string, unknown>;
  for (const k of FEATURE_KEYS) if (typeof ft[k] === "boolean") out.features![k] = ft[k] as boolean;
  const b = r.billing as Record<string, unknown> | undefined;
  if (b && typeof b === "object") {
    const rules: { periodDays?: number; graceDays?: number } = {};
    if (
      Number.isInteger(b.periodDays) &&
      (b.periodDays as number) >= 1 &&
      (b.periodDays as number) <= 3650
    )
      rules.periodDays = b.periodDays as number;
    if (
      Number.isInteger(b.graceDays) &&
      (b.graceDays as number) >= 0 &&
      (b.graceDays as number) <= 90
    )
      rules.graceDays = b.graceDays as number;
    if (Object.keys(rules).length) out.billing = rules;
  }
  return out;
}

export async function getAccess(orgId: string): Promise<AccessConfig> {
  const hit = cache.get(orgId);
  if (hit && hit.at > Date.now()) return hit.cfg;
  const org = await prismaUnscoped.organization.findUnique({
    where: { id: orgId },
    select: { access: true },
  });
  const cfg = cleanAccess(org?.access);
  cache.set(orgId, { at: Date.now() + TTL_MS, cfg });
  return cfg;
}

export function invalidateAccess(orgId: string): void {
  cache.delete(orgId);
}

export async function userCan(
  user: { role: Role; orgId: string },
  perm: Permission,
): Promise<boolean> {
  return roleCan(user.role, perm, (await getAccess(user.orgId)).overrides);
}

export async function featureEnabled(orgId: string, key: FeatureKey): Promise<boolean> {
  return featureOn((await getAccess(orgId)).features, key);
}
