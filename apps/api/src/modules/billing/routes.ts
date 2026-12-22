import { Router } from "express";
import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/async";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/rbac";
import { HttpError } from "../../middleware/errors";
import { env } from "../../config/env";
import { PLAN_LIMITS } from "../../lib/plans";
import { PLAN_PRICE_CENTS, applyPayment, createPendingPayment } from "../../lib/billing";
import { createStripeCheckout, verifyStripeSignature } from "../../lib/payments/stripe";
import { waafiPurchase } from "../../lib/payments/waafi";
import { orgBaseUrl } from "../../lib/org-url";
import { makeLimiter } from "../../lib/rate-limit";
import { writeAudit } from "../../lib/audit";
import { logger } from "../../lib/logger";

/** Subscription payments by the organisation's own administrator. */
export const billingRouter = Router();
billingRouter.use(requireAuth, requirePermission("billing.manage"));

const payLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  message: "Too many payment attempts.",
  perUser: true,
});

billingRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const [org, payments] = await Promise.all([
      prismaUnscoped.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { plan: true, paidUntil: true, status: true },
      }),
      prismaUnscoped.payment.findMany({
        where: { orgId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);
    res.json({
      plan: org.plan,
      paidUntil: org.paidUntil,
      status: org.status,
      prices: Object.fromEntries(Object.entries(PLAN_PRICE_CENTS)),
      methods: {
        card: Boolean(env.STRIPE_SECRET_KEY),
        mobileMoney: Boolean(env.WAAFI_MERCHANT_UID && env.WAAFI_API_USER_ID && env.WAAFI_API_KEY),
      },
      payments,
    });
  }),
);

const payBody = z
  .object({
    plan: z.enum(["STARTER", "BUSINESS", "ENTERPRISE"]),
    months: z.number().int().min(1).max(12).default(1),
    method: z.enum(["card", "waafi"]),
    phone: z.string().trim().max(20).optional(),
  })
  .strict();

billingRouter.post(
  "/checkout",
  payLimiter,
  asyncHandler(async (req, res) => {
    const i = payBody.parse(req.body);
    const orgId = req.user!.orgId;
    const org = await prismaUnscoped.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (org.parentId)
      throw new HttpError(403, "Sub-organisations are billed through their parent", "forbidden");
    const payment = await createPendingPayment({
      orgId,
      provider: i.method === "card" ? "STRIPE" : "WAAFI",
      plan: i.plan,
      months: i.months,
      payerPhone: i.phone,
    });
    const label = PLAN_LIMITS[i.plan].label;

    if (i.method === "card") {
      const base = orgBaseUrl(org.slug);
      const s = await createStripeCheckout({
        paymentId: payment.id,
        orgName: org.name,
        planLabel: `${label} x${i.months}mo`,
        amountCents: payment.amountCents,
        successUrl: `${base}/admin/settings?paid=1`,
        cancelUrl: `${base}/admin/settings?paid=0`,
        customerEmail: req.user!.email,
      });
      await prismaUnscoped.payment.update({
        where: { id: payment.id },
        data: { externalRef: s.id },
      });
      return res.json({ redirectUrl: s.url, paymentId: payment.id });
    }

    if (!i.phone)
      throw new HttpError(400, "Phone number is required for mobile money", "validation_error");
    const r = await waafiPurchase({
      paymentId: payment.id,
      phone: i.phone,
      amountUsd: payment.amountCents / 100,
      description: `HAWLHAYE ${label} ${i.months}mo`,
    });
    if (!r.ok) {
      await prismaUnscoped.payment.update({
        where: { id: payment.id },
        data: {
          status: "FAILED",
          failureReason: (r.message ?? r.code ?? "declined").slice(0, 200),
        },
      });
      throw new HttpError(402, r.message || "Payment was declined or cancelled", "payment_failed");
    }
    await applyPayment(payment.id, r.reference);
    await writeAudit({
      actorId: req.user!.id,
      action: "billing.paid",
      entityType: "Payment",
      entityId: payment.id,
      req,
    });
    res.json({ paid: true, paymentId: payment.id });
  }),
);

/** Provider callbacks. Authenticated by signature, never by cookies. */
export const webhooksRouter = Router();

webhooksRouter.post(
  "/stripe",
  asyncHandler(async (req, res) => {
    if (!env.STRIPE_WEBHOOK_SECRET) throw new HttpError(404, "Not found", "not_found");
    const raw = req.body as Buffer;
    if (
      !Buffer.isBuffer(raw) ||
      !verifyStripeSignature(
        raw,
        req.headers["stripe-signature"] as string | undefined,
        env.STRIPE_WEBHOOK_SECRET,
      )
    ) {
      throw new HttpError(400, "Invalid signature", "invalid_signature");
    }
    const event = JSON.parse(raw.toString()) as {
      type: string;
      data: {
        object: {
          id: string;
          client_reference_id?: string;
          payment_status?: string;
          metadata?: { paymentId?: string };
        };
      };
    };
    const o = event.data.object;
    const paymentId = o.client_reference_id ?? o.metadata?.paymentId;
    if (paymentId && event.type === "checkout.session.completed" && o.payment_status === "paid") {
      await applyPayment(paymentId, o.id);
    } else if (paymentId && event.type === "checkout.session.expired") {
      await prismaUnscoped.payment.updateMany({
        where: { id: paymentId, status: "PENDING" },
        data: { status: "FAILED", failureReason: "expired" },
      });
    } else {
      logger.debug({ type: event.type }, "stripe event ignored");
    }
    res.json({ received: true });
  }),
);
