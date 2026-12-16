import { Router } from "express";
import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/async";
import { HttpError } from "../../middleware/errors";
import { makeLimiter } from "../../lib/rate-limit";
import { strictLimiter } from "../../middleware/rateLimiter";
import { generateToken, hashToken } from "../../lib/tokens";
import { sendAccessVerifyEmail } from "../../lib/mailer";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { PROVIDER_ORG_ID } from "../../lib/plans";

/** How people ask to become a customer. Nothing is created until the provider approves. */
export const accessRouter = Router();

const DISPOSABLE = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "yopmail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "throwawaymail.com",
  "dispostable.com",
]);

const schema = z
  .object({
    organizationName: z.string().trim().min(2).max(120),
    contactName: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(254),
    phone: z.string().trim().max(30).optional(),
    edition: z.enum(["EDUCATION", "BUSINESS"]).default("EDUCATION"),
    expectedUsers: z.coerce.number().int().min(1).max(100000).optional(),
    message: z.string().trim().max(1000).optional(),
    /** Honeypot: real users never see or fill this. */
    website: z.string().max(200).optional(),
  })
  .strict();

accessRouter.post(
  "/",
  strictLimiter,
  asyncHandler(async (req, res) => {
    const i = schema.parse(req.body);
    // Same answer for bots, duplicates and real requests: no oracle for existing accounts.
    const accepted = () =>
      res.status(202).json({ ok: true, message: "Check your email to confirm your request." });
    if (i.website) return accepted();
    if (DISPOSABLE.has(i.email.split("@")[1] ?? "")) {
      throw new HttpError(400, "Please use your organisation's email address", "validation_error");
    }
    const [user, open] = await Promise.all([
      prismaUnscoped.user.findUnique({ where: { email: i.email }, select: { id: true } }),
      prismaUnscoped.accessRequest.count({
        where: { email: i.email, status: { in: ["PENDING_EMAIL", "PENDING_REVIEW"] } },
      }),
    ]);
    if (user || open > 0) return accepted();

    const token = generateToken();
    await prismaUnscoped.accessRequest.create({
      data: {
        organizationName: i.organizationName,
        contactName: i.contactName,
        email: i.email,
        phone: i.phone ?? null,
        edition: i.edition,
        expectedUsers: i.expectedUsers ?? null,
        message: i.message ?? null,
        ip: req.ip ?? null,
        emailTokenHash: hashToken(token),
        emailTokenExpiresAt: new Date(Date.now() + 24 * 3600_000),
      },
    });
    const link = `${env.WEB_ORIGIN}/request-access/verify?token=${encodeURIComponent(token)}`;
    void sendAccessVerifyEmail(i.email, i.organizationName, link).catch((err) =>
      logger.error({ err }, "access verify email failed"),
    );
    return accepted();
  }),
);

accessRouter.post(
  "/verify",
  strictLimiter,
  asyncHandler(async (req, res) => {
    const { token } = z
      .object({ token: z.string().min(20).max(200) })
      .strict()
      .parse(req.body);
    const row = await prismaUnscoped.accessRequest.findUnique({
      where: { emailTokenHash: hashToken(token) },
    });
    if (!row || row.emailTokenExpiresAt < new Date()) {
      throw new HttpError(400, "This link is invalid or has expired", "invalid_token");
    }
    if (row.status === "PENDING_EMAIL") {
      await prismaUnscoped.accessRequest.update({
        where: { id: row.id },
        data: { status: "PENDING_REVIEW", emailVerifiedAt: new Date() },
      });
    }
    res.json({ ok: true });
  }),
);

/* ── Workspace lookup for the two-step login: only name/logo/edition of ACTIVE orgs, by exact slug. ── */
export const workspaceRouter = Router();
const lookupLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 60,
  message: "Too many lookups. Try again later.",
});

/** Directory + search by name or code. At most 30, never the provider org. */
workspaceRouter.get(
  "/",
  lookupLimiter,
  asyncHandler(async (req, res) => {
    const q = String(req.query.q ?? "")
      .trim()
      .slice(0, 60);
    // No query = the directory of subscribed organisations (active, top-level, never the provider).
    const rows = await prismaUnscoped.organization.findMany({
      where: {
        status: "ACTIVE",
        parentId: null,
        id: { not: PROVIDER_ORG_ID },
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { slug: { contains: q.toLowerCase() } },
              ],
            }
          : {}),
      },
      select: { name: true, slug: true, logoUrl: true, edition: true },
      orderBy: { name: "asc" },
      take: 30,
    });
    res.json({ workspaces: rows });
  }),
);

workspaceRouter.get(
  "/:slug",
  lookupLimiter,
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug).toLowerCase().slice(0, 60);
    const org = await prismaUnscoped.organization.findUnique({
      where: { slug },
      select: { name: true, slug: true, logoUrl: true, edition: true, status: true },
    });
    if (!org || org.status !== "ACTIVE")
      throw new HttpError(404, "Workspace not found", "not_found");
    res.json({
      workspace: { name: org.name, slug: org.slug, logoUrl: org.logoUrl, edition: org.edition },
    });
  }),
);
