import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prismaUnscoped } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/async";
import { HttpError } from "../../middleware/errors";
import { env } from "../../config/env";
import { PLAN_LIMITS, PLAN_ORDER, serializeLimits, PROVIDER_ORG_ID } from "../../lib/plans";
import { PLAN_PRICE_CENTS, applyPayment, createPendingPayment } from "../../lib/billing";
import { provisionOrg } from "../../lib/provision";
import { generateToken, hashToken } from "../../lib/tokens";
import { sendOrgWelcomeEmail } from "../../lib/mailer";
import { orgBaseUrl } from "../../lib/org-url";
import { logger } from "../../lib/logger";
import { passwordSchema } from "../../lib/password-policy";
import { makeLimiter } from "../../lib/rate-limit";
import { requireAuth } from "../../middleware/auth";

/**
 * Machine API for the eALIF portal. Authenticated ONLY by the X-Provider-Key header
 * (constant-time compare); disabled entirely when PROVIDER_API_KEY is unset.
 */
export const providerRouter = Router();

const keyFailLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 60,
  message: "Too many requests.",
});
const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Two ways in: the eALIF portal (X-Provider-Key) or a logged-in administrator of the provider org
 * (session cookie, full CSRF protection: CSRF is only skipped when the key header is present).
 */
export const requireProviderKey: RequestHandler = (req, res, next) => {
  const given = req.headers["x-provider-key"];
  if (given === undefined) {
    return requireAuth(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (!req.user?.isProvider)
        return next(new HttpError(403, "Provider access only", "forbidden"));
      next();
    });
  }
  if (!env.PROVIDER_API_KEY) return next(new HttpError(404, "Not found", "not_found"));
  if (typeof given !== "string" || !timingSafeEqual(digest(given), digest(env.PROVIDER_API_KEY))) {
    return next(new HttpError(401, "Invalid provider key", "unauthenticated"));
  }
  next();
};
providerRouter.use(keyFailLimiter, requireProviderKey);

const planEnum = z.enum(["FREE", "STARTER", "BUSINESS", "ENTERPRISE"]);
const editionEnum = z.enum(["EDUCATION", "BUSINESS"]);

providerRouter.get("/plans", (_req, res) => {
  res.json({
    plans: PLAN_ORDER.map((p) => ({
      key: p,
      priceCentsPerMonth: PLAN_PRICE_CENTS[p],
      ...serializeLimits(PLAN_LIMITS[p]),
    })),
  });
});

providerRouter.get(
  "/orgs",
  asyncHandler(async (_req, res) => {
    const orgs = await prismaUnscoped.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { users: true, tasks: true } } },
    });
    res.json({
      organizations: orgs.map(({ logoUrl: _l, ...o }) => ({
        ...o,
        users: o._count.users,
        tasks: o._count.tasks,
      })),
    });
  }),
);

providerRouter.patch(
  "/orgs/:id",
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    if (id === PROVIDER_ORG_ID)
      throw new HttpError(403, "The provider organisation cannot be modified here", "forbidden");
    const input = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        plan: planEnum.optional(),
        edition: editionEnum.optional(),
        status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
        suspendedReason: z.string().trim().max(300).nullable().optional(),
        paidUntil: z.coerce.date().nullable().optional(),
        storageAddonMb: z.number().int().min(0).max(10_000_000).optional(),
      })
      .strict()
      .parse(req.body);
    const data = { ...input, ...(input.status === "ACTIVE" ? { suspendedReason: null } : {}) };
    const org = await prismaUnscoped.organization.update({ where: { id }, data });
    // Suspension takes effect immediately for existing sessions via requireAuth; also drop them.
    if (input.status === "SUSPENDED") {
      await prismaUnscoped.session.updateMany({
        where: { revokedAt: null, user: { orgId: id } },
        data: { revokedAt: new Date() },
      });
    }
    res.json({ organization: org });
  }),
);

providerRouter.post(
  "/orgs",
  asyncHandler(async (req, res) => {
    const i = z
      .object({
        name: z.string().trim().min(2).max(120),
        adminName: z.string().trim().min(2).max(120),
        adminEmail: z.string().trim().toLowerCase().email(),
        plan: planEnum.default("STARTER"),
        edition: editionEnum.default("EDUCATION"),
        months: z.number().int().min(0).max(36).default(1),
        /** Optional: set the first password directly (handy without SMTP). It must still be changed at first login. */
        adminPassword: passwordSchema.optional(),
      })
      .strict()
      .parse(req.body);
    res.status(201).json(await createCustomer(i));
  }),
);

async function createCustomer(i: {
  name: string;
  adminName: string;
  adminEmail: string;
  plan: z.infer<typeof planEnum>;
  edition: z.infer<typeof editionEnum>;
  months: number;
  adminPassword?: string;
}) {
  const { orgId, slug, adminId } = await provisionOrg({
    name: i.name,
    adminName: i.adminName,
    adminEmail: i.adminEmail,
    adminPassword: i.adminPassword ?? randomBytes(24).toString("base64url") + "aA1!",
    mustChangePassword: true,
    plan: i.plan,
    edition: i.edition,
    paidUntil: i.months > 0 ? new Date(Date.now() + i.months * 30 * 86400_000) : null,
  });
  const token = generateToken();
  await prismaUnscoped.passwordReset.create({
    data: {
      userId: adminId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 72 * 3600_000),
    },
  });
  const link = `${orgBaseUrl(slug)}/reset-password?token=${encodeURIComponent(token)}`;
  void sendOrgWelcomeEmail(i.adminEmail, i.name, link).catch((err) =>
    logger.error({ err }, "welcome email failed"),
  );
  return { organization: { id: orgId, slug }, welcomeLinkSent: true };
}

providerRouter.get(
  "/access-requests",
  asyncHandler(async (req, res) => {
    const status = z
      .enum(["PENDING_EMAIL", "PENDING_REVIEW", "APPROVED", "REJECTED"])
      .optional()
      .parse(req.query.status);
    const rows = await prismaUnscoped.accessRequest.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        organizationName: true,
        contactName: true,
        email: true,
        phone: true,
        edition: true,
        expectedUsers: true,
        message: true,
        status: true,
        emailVerifiedAt: true,
        reviewNote: true,
        reviewedAt: true,
        orgId: true,
        createdAt: true,
      },
    });
    res.json({ requests: rows });
  }),
);

providerRouter.post(
  "/access-requests/:id/approve",
  asyncHandler(async (req, res) => {
    const i = z
      .object({
        plan: planEnum.default("STARTER"),
        months: z.number().int().min(0).max(36).default(1),
      })
      .strict()
      .parse(req.body ?? {});
    const id = String(req.params.id);
    // Claim atomically so a double-click cannot create two orgs.
    const claimed = await prismaUnscoped.accessRequest.updateMany({
      where: { id, status: "PENDING_REVIEW" },
      data: { status: "APPROVED", reviewedAt: new Date() },
    });
    if (claimed.count !== 1) throw new HttpError(409, "Request is not awaiting review", "conflict");
    const r = await prismaUnscoped.accessRequest.findUniqueOrThrow({ where: { id } });
    try {
      const out = await createCustomer({
        name: r.organizationName,
        adminName: r.contactName,
        adminEmail: r.email,
        plan: i.plan,
        edition: r.edition,
        months: i.months,
      });
      await prismaUnscoped.accessRequest.update({
        where: { id },
        data: { orgId: out.organization.id },
      });
      res.json(out);
    } catch (e) {
      await prismaUnscoped.accessRequest.update({
        where: { id },
        data: { status: "PENDING_REVIEW", reviewedAt: null },
      });
      throw e;
    }
  }),
);

providerRouter.post(
  "/access-requests/:id/reject",
  asyncHandler(async (req, res) => {
    const { note } = z
      .object({ note: z.string().trim().max(500).optional() })
      .strict()
      .parse(req.body ?? {});
    const done = await prismaUnscoped.accessRequest.updateMany({
      where: { id: String(req.params.id), status: { in: ["PENDING_REVIEW", "PENDING_EMAIL"] } },
      data: { status: "REJECTED", reviewNote: note ?? null, reviewedAt: new Date() },
    });
    if (done.count !== 1) throw new HttpError(409, "Request cannot be rejected", "conflict");
    res.json({ ok: true });
  }),
);

providerRouter.get(
  "/payments",
  asyncHandler(async (_req, res) => {
    const payments = await prismaUnscoped.payment.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { organization: { select: { name: true, slug: true } } },
    });
    res.json({ payments });
  }),
);

/** Bank transfer / cash: the portal records it and the subscription is extended immediately. */
providerRouter.post(
  "/orgs/:id/payments/manual",
  asyncHandler(async (req, res) => {
    const i = z
      .object({
        plan: planEnum,
        months: z.number().int().min(1).max(36),
        reference: z.string().max(100).optional(),
      })
      .strict()
      .parse(req.body);
    const p = await createPendingPayment({
      orgId: String(req.params.id),
      provider: "MANUAL",
      plan: i.plan,
      months: i.months,
    });
    await applyPayment(p.id, i.reference);
    res.status(201).json({ paymentId: p.id });
  }),
);
