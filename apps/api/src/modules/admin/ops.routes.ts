import { Router } from "express";
import os from "node:os";
import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/async";
import { HttpError } from "../../middleware/errors";
import { writeAudit } from "../../lib/audit";
import { FEATURE_KEYS, featureDefault, featureOn } from "@hawl/shared";
import type { FeatureKey } from "@hawl/shared";
import type { Prisma } from "../../generated/prisma/client";
import { cleanAccess, invalidateAccess } from "../../lib/access";

const STAGES = ["DRAFT", "SANDBOX", "LIVE"] as const;
const KINDS = ["patch", "feature", "maintenance", "security"] as const;

/** Vendor (eALIF) only: diagnostics and the staged update/patch feed. */
export const opsRouter = Router();
opsRouter.use(requireAuth, (req, _res, next) => {
  if (!req.user?.isProvider) {
    return next(new HttpError(403, "Only the vendor organisation can use this.", "forbidden"));
  }
  next();
});

type Check = { id: string; label: string; status: "ok" | "warn" | "fail"; detail: string };

opsRouter.get(
  "/diagnostics",
  asyncHandler(async (_req, res) => {
    const checks: Check[] = [];

    // Database round-trip
    const t0 = Date.now();
    try {
      await prismaUnscoped.$queryRaw`SELECT 1`;
      const ms = Date.now() - t0;
      checks.push({
        id: "db",
        label: "Database",
        status: ms > 800 ? "warn" : "ok",
        detail: `Responded in ${ms} ms`,
      });
    } catch {
      checks.push({ id: "db", label: "Database", status: "fail", detail: "Query failed" });
    }

    // Migrations
    try {
      const rows = await prismaUnscoped.$queryRaw<
        { migration_name: string; finished_at: Date | null }[]
      >`SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY started_at DESC LIMIT 200`;
      const pending = rows.filter((r) => !r.finished_at).length;
      checks.push({
        id: "migrations",
        label: "Database migrations",
        status: pending > 0 ? "fail" : "ok",
        detail:
          pending > 0
            ? `${pending} migration(s) did not finish. Latest: ${rows[0]?.migration_name}`
            : `${rows.length} applied. Latest: ${rows[0]?.migration_name ?? "none"}`,
      });
    } catch {
      checks.push({
        id: "migrations",
        label: "Database migrations",
        status: "warn",
        detail: "Could not read the migration table",
      });
    }

    // Configuration present (names only, never values)
    const env = process.env;
    const flags: [string, string, boolean][] = [
      ["Email (SMTP)", "SMTP_HOST", !!env.SMTP_HOST],
      ["Card payments (Stripe)", "STRIPE_SECRET_KEY", !!env.STRIPE_SECRET_KEY],
      ["Mobile money (WaafiPay)", "WAAFI_API_KEY", !!env.WAAFI_API_KEY],
      ["Customer provisioning key", "PROVIDER_API_KEY", !!env.PROVIDER_API_KEY],
      ["Error monitoring (Sentry)", "SENTRY_DSN", !!env.SENTRY_DSN],
      ["Cache (Redis)", "REDIS_URL", !!env.REDIS_URL],
    ];
    for (const [label, name, present] of flags) {
      checks.push({
        id: `cfg-${name}`,
        label,
        status: present ? "ok" : "warn",
        detail: present ? "Configured" : `Not configured (${name})`,
      });
    }

    // Production safety
    checks.push({
      id: "node-env",
      label: "Environment mode",
      status: env.NODE_ENV === "production" ? "ok" : "warn",
      detail: `NODE_ENV=${env.NODE_ENV ?? "unset"}`,
    });

    // Customers
    try {
      const [orgs, suspended, overdue] = await Promise.all([
        prismaUnscoped.organization.count(),
        prismaUnscoped.organization.count({ where: { status: "SUSPENDED" } }),
        prismaUnscoped.organization.count({ where: { paidUntil: { lt: new Date() } } }),
      ]);
      checks.push({
        id: "customers",
        label: "Customer organisations",
        status: suspended > 0 || overdue > 0 ? "warn" : "ok",
        detail: `${orgs} total, ${suspended} suspended, ${overdue} past their paid-until date`,
      });
    } catch {
      /* organisation table unreadable: DB check above already reports it */
    }

    const mem = process.memoryUsage();
    res.json({
      data: {
        checkedAt: new Date().toISOString(),
        runtime: {
          node: process.version,
          uptimeSeconds: Math.round(process.uptime()),
          rssMb: Math.round(mem.rss / 1048576),
          heapMb: Math.round(mem.heapUsed / 1048576),
          load1: Number(os.loadavg()[0].toFixed(2)),
          cpus: os.cpus().length,
          commit: (env.RENDER_GIT_COMMIT ?? env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7) || null,
        },
        checks,
        summary: {
          ok: checks.filter((c) => c.status === "ok").length,
          warn: checks.filter((c) => c.status === "warn").length,
          fail: checks.filter((c) => c.status === "fail").length,
        },
      },
    });
  }),
);

const updateSchema = z
  .object({
    version: z.string().trim().min(1).max(32),
    title: z.string().trim().min(3).max(140),
    body: z.string().trim().min(3).max(5000),
    kind: z.enum(KINDS).default("patch"),
  })
  .strict();

opsRouter.get(
  "/updates",
  asyncHandler(async (_req, res) => {
    const rows = await prismaUnscoped.platformUpdate.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({ data: rows });
  }),
);

opsRouter.post(
  "/updates",
  asyncHandler(async (req, res) => {
    const input = updateSchema.parse(req.body);
    const row = await prismaUnscoped.platformUpdate.create({
      data: { ...input, createdById: req.user!.id },
    });
    await writeAudit({
      actorId: req.user!.id,
      action: "platform_update.created",
      entityType: "platform_update",
      entityId: row.id,
      req,
    });
    res.status(201).json({ data: row });
  }),
);

opsRouter.patch(
  "/updates/:id",
  asyncHandler(async (req, res) => {
    const patch = updateSchema
      .partial()
      .extend({ stage: z.enum(STAGES).optional() })
      .strict()
      .parse(req.body);
    const existing = await prismaUnscoped.platformUpdate.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!existing) throw new HttpError(404, "Update not found.", "not_found");
    const goingLive = patch.stage === "LIVE" && existing.stage !== "LIVE";
    const row = await prismaUnscoped.platformUpdate.update({
      where: { id: existing.id },
      data: { ...patch, ...(goingLive ? { publishedAt: new Date() } : {}) },
    });
    await writeAudit({
      actorId: req.user!.id,
      action: "platform_update.changed",
      entityType: "platform_update",
      entityId: row.id,
      meta: { stage: row.stage },
      req,
    });
    res.json({ data: row });
  }),
);

opsRouter.delete(
  "/updates/:id",
  asyncHandler(async (req, res) => {
    await prismaUnscoped.platformUpdate.deleteMany({ where: { id: String(req.params.id) } });
    res.json({ data: { ok: true } });
  }),
);

/* ───────── customer organisations: see them and control which features they get ───────── */

opsRouter.get(
  "/orgs",
  asyncHandler(async (_req, res) => {
    const rows = await prismaUnscoped.organization.findMany({
      orderBy: { name: "asc" },
      take: 200,
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
        status: true,
        paidUntil: true,
        access: true,
        _count: { select: { users: true } },
      },
    });
    res.json({
      data: rows.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        plan: o.plan,
        status: o.status,
        paidUntil: o.paidUntil,
        users: o._count.users,
        billing: {
          periodDays: cleanAccess(o.access).billing?.periodDays ?? 30,
          graceDays: cleanAccess(o.access).billing?.graceDays ?? null,
        },
        features: Object.fromEntries(
          FEATURE_KEYS.map((k) => [k, featureOn(cleanAccess(o.access).features, k)]),
        ),
      })),
    });
  }),
);

const orgFeatureSchema = z
  .object({ key: z.enum(FEATURE_KEYS as unknown as [string, ...string[]]), enabled: z.boolean() })
  .strict();

opsRouter.put(
  "/orgs/:id/features",
  asyncHandler(async (req, res) => {
    const { key, enabled } = orgFeatureSchema.parse(req.body);
    const id = String(req.params.id);
    const org = await prismaUnscoped.organization.findUnique({
      where: { id },
      select: { access: true },
    });
    if (!org) throw new HttpError(404, "Organisation not found.", "not_found");
    const cfg = cleanAccess(org.access);
    const flags = cfg.features as Record<string, boolean>;
    if (enabled === featureDefault(key as FeatureKey)) delete flags[key];
    else flags[key] = enabled;
    await prismaUnscoped.organization.update({
      where: { id },
      data: { access: cfg as unknown as Prisma.InputJsonValue },
    });
    invalidateAccess(id);
    await writeAudit({
      actorId: req.user!.id,
      action: "org.feature_changed",
      entityType: "organization",
      entityId: id,
      meta: { key, enabled },
      req,
    });
    res.json({ data: { ok: true } });
  }),
);

const billingSchema = z
  .object({
    periodDays: z.number().int().min(1).max(3650),
    /** null = use the server default grace period. */
    graceDays: z.number().int().min(0).max(90).nullable(),
    /** Optional: set the paid-until date directly (for example to align with a contract). */
    paidUntil: z.coerce.date().nullable().optional(),
  })
  .strict();

opsRouter.put(
  "/orgs/:id/billing",
  asyncHandler(async (req, res) => {
    const i = billingSchema.parse(req.body);
    const id = String(req.params.id);
    const org = await prismaUnscoped.organization.findUnique({
      where: { id },
      select: { access: true },
    });
    if (!org) throw new HttpError(404, "Organisation not found.", "not_found");
    const cfg = cleanAccess(org.access);
    cfg.billing = {
      periodDays: i.periodDays,
      ...(i.graceDays === null ? {} : { graceDays: i.graceDays }),
    };
    await prismaUnscoped.organization.update({
      where: { id },
      data: {
        access: cfg as unknown as Prisma.InputJsonValue,
        ...(i.paidUntil !== undefined ? { paidUntil: i.paidUntil } : {}),
      },
    });
    invalidateAccess(id);
    await writeAudit({
      actorId: req.user!.id,
      action: "org.billing_rules_changed",
      entityType: "organization",
      entityId: id,
      meta: { periodDays: i.periodDays, graceDays: i.graceDays },
      req,
    });
    res.json({ data: { ok: true } });
  }),
);

/* ───────── help center (shared by every organisation, written by eALIF) ───────── */

const catSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]{2,60}$/),
    icon: z.string().trim().max(40).nullable().optional(),
    order: z.number().int().min(0).max(999).optional(),
  })
  .strict();
const artSchema = z
  .object({
    categoryId: z.string().min(1),
    title: z.string().trim().min(2).max(160),
    content: z.string().trim().min(1).max(20000),
    videoUrl: z.string().url().max(500).nullable().optional(),
    fileUrl: z.string().url().max(500).nullable().optional(),
    order: z.number().int().min(0).max(999).optional(),
    published: z.boolean().optional(),
  })
  .strict();
const httpOnly = (u: string | null | undefined) => !u || /^https?:\/\//i.test(u);

opsRouter.get(
  "/help",
  asyncHandler(async (_req, res) => {
    res.json({
      data: await prismaUnscoped.helpCategory.findMany({
        orderBy: { order: "asc" },
        include: { articles: { orderBy: { order: "asc" } } },
      }),
    });
  }),
);
opsRouter.post(
  "/help/categories",
  asyncHandler(async (req, res) => {
    const input = catSchema.parse(req.body);
    res.status(201).json({ data: await prismaUnscoped.helpCategory.create({ data: input }) });
  }),
);
opsRouter.patch(
  "/help/categories/:id",
  asyncHandler(async (req, res) => {
    const input = catSchema.partial().parse(req.body);
    res.json({
      data: await prismaUnscoped.helpCategory.update({
        where: { id: String(req.params.id) },
        data: input,
      }),
    });
  }),
);
opsRouter.delete(
  "/help/categories/:id",
  asyncHandler(async (req, res) => {
    await prismaUnscoped.helpCategory.deleteMany({ where: { id: String(req.params.id) } });
    res.json({ data: { ok: true } });
  }),
);
opsRouter.post(
  "/help/articles",
  asyncHandler(async (req, res) => {
    const input = artSchema.parse(req.body);
    if (!httpOnly(input.videoUrl) || !httpOnly(input.fileUrl))
      throw new HttpError(400, "Links must start with http or https.", "bad_request");
    res.status(201).json({ data: await prismaUnscoped.helpArticle.create({ data: input }) });
  }),
);
opsRouter.patch(
  "/help/articles/:id",
  asyncHandler(async (req, res) => {
    const input = artSchema.partial().parse(req.body);
    if (!httpOnly(input.videoUrl) || !httpOnly(input.fileUrl))
      throw new HttpError(400, "Links must start with http or https.", "bad_request");
    res.json({
      data: await prismaUnscoped.helpArticle.update({
        where: { id: String(req.params.id) },
        data: input,
      }),
    });
  }),
);
opsRouter.delete(
  "/help/articles/:id",
  asyncHandler(async (req, res) => {
    await prismaUnscoped.helpArticle.deleteMany({ where: { id: String(req.params.id) } });
    res.json({ data: { ok: true } });
  }),
);

/** Every signed-in user: what's new. The vendor org also sees SANDBOX items (marked), for testing before release. */
export const updatesRouter = Router();
updatesRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const stages = req.user!.isProvider ? ["LIVE", "SANDBOX"] : ["LIVE"];
    const rows = await prismaUnscoped.platformUpdate.findMany({
      where: { stage: { in: stages } },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 30,
      select: {
        id: true,
        version: true,
        title: true,
        body: true,
        kind: true,
        stage: true,
        publishedAt: true,
        createdAt: true,
      },
    });
    res.json({ data: rows });
  }),
);
