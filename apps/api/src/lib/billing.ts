import type { Plan, PayProvider } from "../generated/prisma/client";
import { prismaUnscoped } from "./prisma";
import { env } from "../config/env";
import { PROVIDER_ORG_ID } from "./plans";
import { cleanAccess } from "./access";

/** Monthly list price in USD cents. Single source of truth for Stripe and Waafi. */
export const PLAN_PRICE_CENTS: Record<Plan, number> = {
  FREE: 0,
  STARTER: 2900,
  BUSINESS: 9900,
  ENTERPRISE: 29900,
};

export type OrgBillingState = {
  id: string;
  status: "ACTIVE" | "SUSPENDED";
  paidUntil: Date | null;
  suspendedReason?: string | null;
  /** Raw per-org access JSON (carries the provider's billing rules). */
  access?: unknown;
};

/**
 * Why an org must be blocked right now, or null.
 * Unpaid orgs are cut off automatically once paidUntil + grace has passed; the vendor org is never blocked.
 */
export function orgBlockReason(
  org: OrgBillingState,
  now = new Date(),
): "suspended" | "payment_overdue" | null {
  if (org.id === PROVIDER_ORG_ID) return null;
  if (org.status === "SUSPENDED") return "suspended";
  if (org.paidUntil) {
    const cutoff =
      org.paidUntil.getTime() +
      (cleanAccess(org.access).billing?.graceDays ?? env.BILLING_GRACE_DAYS) * 86400_000;
    if (now.getTime() > cutoff) return "payment_overdue";
  }
  return null;
}

export function blockMessage(reason: "suspended" | "payment_overdue"): string {
  return reason === "payment_overdue"
    ? "Your subscription has expired. Please renew to restore access."
    : "This organization is suspended. Contact your provider.";
}

/** Idempotent: a payment is applied once, no matter how often the provider's webhook fires. */
export async function applyPayment(paymentId: string, externalRef?: string): Promise<boolean> {
  return prismaUnscoped.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!p || p.status === "PAID") return false;
    const org = await tx.organization.findUniqueOrThrow({ where: { id: p.orgId } });
    const base = org.paidUntil && org.paidUntil > new Date() ? org.paidUntil : new Date();
    const paidUntil = new Date(
      base.getTime() + p.months * (cleanAccess(org.access).billing?.periodDays ?? 30) * 86400_000,
    );
    await tx.payment.update({
      where: { id: p.id },
      data: { status: "PAID", paidAt: new Date(), externalRef: externalRef ?? p.externalRef },
    });
    await tx.organization.update({
      where: { id: p.orgId },
      data: { plan: p.plan, paidUntil, status: "ACTIVE", suspendedReason: null },
    });
    return true;
  });
}

export async function createPendingPayment(args: {
  orgId: string;
  provider: PayProvider;
  plan: Plan;
  months: number;
  payerPhone?: string;
}) {
  const amountCents = PLAN_PRICE_CENTS[args.plan] * args.months;
  return prismaUnscoped.payment.create({
    data: { ...args, amountCents, currency: "USD" },
  });
}
