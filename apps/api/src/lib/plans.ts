import type { Plan } from "../generated/prisma/client";
import { prismaUnscoped } from "./prisma";
import { HttpError } from "../middleware/errors";

/** The organization run by the software vendor. Its administrators can manage every customer org. */
export const PROVIDER_ORG_ID = process.env.PROVIDER_ORG_ID?.trim() || "org_eallif";

export type PlanLimits = {
  label: string;
  users: number;
  offices: number;
  storageMb: number;
  /** Sub-organisations an org on this plan may create (premium plans only). */
  subOrgs: number;
};

/** Infinity = unlimited. This table is the single source of truth: server enforcement AND the UI read it. */
export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  FREE: { label: "Free", users: 5, offices: 3, storageMb: 1024, subOrgs: 0 },
  STARTER: { label: "Starter", users: 25, offices: 10, storageMb: 10 * 1024, subOrgs: 0 },
  BUSINESS: { label: "Business", users: 100, offices: 50, storageMb: 100 * 1024, subOrgs: 3 },
  ENTERPRISE: {
    label: "Enterprise",
    users: Infinity,
    offices: Infinity,
    storageMb: Infinity,
    subOrgs: Infinity,
  },
};

export const PLAN_ORDER: Plan[] = ["FREE", "STARTER", "BUSINESS", "ENTERPRISE"];

/** JSON-safe version of the limits (Infinity -> null). */
export function serializeLimits(l: PlanLimits) {
  const n = (v: number) => (v === Infinity ? null : v);
  return {
    label: l.label,
    users: n(l.users),
    offices: n(l.offices),
    storageMb: n(l.storageMb),
    subOrgs: n(l.subOrgs),
  };
}

export async function orgPlan(orgId: string): Promise<{ plan: Plan; limits: PlanLimits }> {
  const org = await prismaUnscoped.organization.findUnique({
    where: { id: orgId },
    select: { plan: true },
  });
  if (!org) throw new HttpError(404, "Organization not found", "not_found");
  return { plan: org.plan, limits: PLAN_LIMITS[org.plan] };
}

function upgrade(what: string, max: number, label: string): never {
  throw new HttpError(
    402,
    `Your ${label} plan allows ${max} ${what}. Upgrade your plan to add more.`,
    "plan_limit",
  );
}

export async function assertUserSlot(orgId: string): Promise<void> {
  const { limits } = await orgPlan(orgId);
  if (limits.users === Infinity) return;
  const [users, pending] = await Promise.all([
    prismaUnscoped.user.count({ where: { orgId, active: true } }),
    prismaUnscoped.invite.count({
      where: { orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    }),
  ]);
  if (users + pending >= limits.users)
    upgrade("users (including pending invites)", limits.users, limits.label);
}

export async function assertOfficeSlot(orgId: string): Promise<void> {
  const { limits } = await orgPlan(orgId);
  if (limits.offices === Infinity) return;
  const n = await prismaUnscoped.office.count({ where: { orgId } });
  if (n >= limits.offices) upgrade("offices", limits.offices, limits.label);
}

export async function assertSubOrgSlot(orgId: string): Promise<void> {
  const org = await prismaUnscoped.organization.findUnique({
    where: { id: orgId },
    select: { plan: true, parentId: true },
  });
  if (!org) throw new HttpError(404, "Organization not found", "not_found");
  const limits = PLAN_LIMITS[org.plan];
  if (org.parentId) {
    throw new HttpError(
      403,
      "Sub-organisations cannot have their own sub-organisations.",
      "forbidden",
    );
  }
  if (limits.subOrgs === 0) {
    throw new HttpError(
      402,
      `Sub-organisations are a premium feature. Upgrade from the ${limits.label} plan.`,
      "plan_limit",
    );
  }
  if (limits.subOrgs === Infinity) return;
  const n = await prismaUnscoped.organization.count({ where: { parentId: orgId } });
  if (n >= limits.subOrgs) upgrade("sub-organisations", limits.subOrgs, limits.label);
}
