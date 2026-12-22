import { Router } from "express";
import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { Prisma } from "../../generated/prisma/client";
import { asyncHandler } from "../../middleware/async";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/rbac";
import { HttpError } from "../../middleware/errors";
import { passwordSchema } from "../../lib/password-policy";
import { writeAudit } from "../../lib/audit";
import { invalidateSettingsCache } from "../../middleware/settings";
import { PLAN_LIMITS, PLAN_ORDER, assertSubOrgSlot, serializeLimits } from "../../lib/plans";

import { hashToken } from "../../lib/tokens";
import { SESSION_COOKIE } from "../../lib/cookies";
import { runAsTenant } from "../../lib/tenant";
import { provisionOrg } from "../../lib/provision";

/* ───────────── Own organisation (administrators) ───────────── */
export const orgRouter = Router();
orgRouter.use(requireAuth, requirePermission("org.manage"));

const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO_CHARS = 400_000; // ~300 KB of image

async function summary(orgId: string) {
  const org = await prismaUnscoped.organization.findUnique({
    where: { id: orgId },
    include: { parent: { select: { id: true, name: true } } },
  });
  if (!org) throw new HttpError(404, "Organization not found", "not_found");
  const limits = PLAN_LIMITS[org.plan];
  const [users, offices, subOrgs, storage] = await Promise.all([
    prismaUnscoped.user.count({ where: { orgId, active: true } }),
    prismaUnscoped.office.count({ where: { orgId } }),
    prismaUnscoped.organization.count({ where: { parentId: orgId } }),
    prismaUnscoped.attachment
      .aggregate({ where: { orgId }, _sum: { sizeBytes: true } })
      .catch(() => null),
  ]);
  const storageMb = Math.round(((storage?._sum?.sizeBytes as number | null) ?? 0) / 1048576);
  return {
    organization: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      logoUrl: org.logoUrl,
      edition: org.edition,
      roleLabels: org.roleLabels,
      plan: org.plan,
      status: org.status,
      trialEndsAt: org.trialEndsAt,
      parent: org.parent,
    },
    limits: serializeLimits({ ...limits, storageMb: limits.storageMb + (org.storageAddonMb ?? 0) }),
    storageAddonMb: org.storageAddonMb ?? 0,
    usage: { users, offices, subOrgs, storageMb },
    canHaveSubOrgs: !org.parentId && limits.subOrgs > 0,
    plans: PLAN_ORDER.map((p) => ({ key: p, ...serializeLimits(PLAN_LIMITS[p]) })),
  };
}

orgRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ ...(await summary(req.user!.orgId)), isProvider: req.user!.isProvider });
  }),
);

const patchOrgSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    logoUrl: z
      .string()
      .max(MAX_LOGO_CHARS, "Logo is too large (max ~300 KB)")
      .regex(LOGO_RE, "Logo must be a PNG, JPEG or WebP image")
      .nullable()
      .optional(),
    // Display names for the system roles. Empty/absent keys fall back to the edition defaults.
    roleLabels: z
      .partialRecord(
        z.enum([
          "DEAN",
          "DEPUTY",
          "FACULTY_COORDINATOR",
          "LABS_COORDINATOR",
          "ADMINISTRATOR",
          "LAB_TECHNICIAN",
        ]),
        z.string().trim().max(40),
      )
      .nullable()
      .optional(),
  })
  .strict();

function cleanRoleLabels(v: Record<string, string> | null | undefined) {
  if (!v) return null;
  const out = Object.fromEntries(Object.entries(v).filter(([, l]) => l.trim().length > 0));
  return Object.keys(out).length ? out : null;
}

orgRouter.patch(
  "/",
  asyncHandler(async (req, res) => {
    const input = patchOrgSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const { roleLabels, ...rest } = input;
    await prismaUnscoped.organization.update({
      where: { id: orgId },
      data: {
        ...rest,
        ...(roleLabels !== undefined
          ? { roleLabels: cleanRoleLabels(roleLabels) ?? Prisma.DbNull }
          : {}),
      },
    });
    // Keep the display settings (sidebar, reports) in sync with the profile.
    await prismaUnscoped.systemSettings.updateMany({
      where: { orgId },
      data: {
        ...(input.name ? { universityName: input.name } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      },
    });
    invalidateSettingsCache(orgId);
    await writeAudit({
      actorId: req.user!.id,
      action: "org.updated",
      entityType: "Organization",
      entityId: orgId,
      req,
    });
    res.json(await summary(orgId));
  }),
);

/* ───────────── Sub-organisations (premium plans) ───────────── */
const childView = async (parentId: string) => {
  const kids = await prismaUnscoped.organization.findMany({
    where: { parentId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { users: true } } },
  });
  return kids.map((k) => ({
    id: k.id,
    name: k.name,
    slug: k.slug,
    logoUrl: k.logoUrl,
    plan: k.plan,
    status: k.status,
    users: k._count.users,
    createdAt: k.createdAt,
  }));
};

orgRouter.get(
  "/children",
  asyncHandler(async (req, res) => {
    res.json({ organizations: await childView(req.user!.homeOrgId) });
  }),
);

const childSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    adminName: z.string().trim().min(2).max(120),
    adminEmail: z.string().email().max(254),
    adminPassword: passwordSchema,
  })
  .strict();

orgRouter.post(
  "/children",
  asyncHandler(async (req, res) => {
    const input = childSchema.parse(req.body);
    const parentId = req.user!.homeOrgId;
    await assertSubOrgSlot(parentId);
    const parent = await prismaUnscoped.organization.findUniqueOrThrow({
      where: { id: parentId },
      select: { plan: true },
    });
    const { orgId, adminId } = await provisionOrg({ ...input, parentId, plan: parent.plan });
    await writeAudit({
      actorId: req.user!.id,
      action: "org.child_created",
      entityType: "Organization",
      entityId: orgId,
      meta: { adminId } as never,
      req,
    });
    res.status(201).json({ organizations: await childView(parentId) });
  }),
);

orgRouter.patch(
  "/children/:id",
  asyncHandler(async (req, res) => {
    const { status } = z
      .object({ status: z.enum(["ACTIVE", "SUSPENDED"]) })
      .strict()
      .parse(req.body);
    const id = String(req.params.id);
    const kid = await prismaUnscoped.organization.findFirst({
      where: { id, parentId: req.user!.homeOrgId },
    });
    if (!kid) throw new HttpError(404, "Sub-organisation not found", "not_found");
    await prismaUnscoped.organization.update({ where: { id }, data: { status } });
    await writeAudit({
      actorId: req.user!.id,
      action: status === "SUSPENDED" ? "org.child_suspended" : "org.child_activated",
      entityType: "Organization",
      entityId: id,
      req,
    });
    res.json({ organizations: await childView(req.user!.homeOrgId) });
  }),
);

/* ───────────── Parent-org switcher ───────────── */
orgRouter.get(
  "/switch",
  asyncHandler(async (req, res) => {
    const home = req.user!.homeOrgId;
    const [session, kids, homeOrg] = await Promise.all([
      currentSession(req),
      childView(home),
      prismaUnscoped.organization.findUnique({
        where: { id: home },
        select: { id: true, name: true, slug: true },
      }),
    ]);
    const canSwitch = !req.user!.isProvider && !req.user!.impersonatedById && kids.length > 0;
    res.json({
      canSwitch,
      home: homeOrg,
      activeOrgId:
        canSwitch && session?.activeOrgId && kids.some((k) => k.id === session.activeOrgId)
          ? session.activeOrgId
          : null,
      children: canSwitch ? kids.filter((k) => k.status === "ACTIVE") : [],
    });
  }),
);

orgRouter.post(
  "/switch",
  asyncHandler(async (req, res) => {
    const { orgId } = z
      .object({ orgId: z.string().min(1).max(64).nullable() })
      .strict()
      .parse(req.body);
    const home = req.user!.homeOrgId;
    if (req.user!.isProvider || req.user!.impersonatedById)
      throw new HttpError(403, "Not available for this session", "forbidden");
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new HttpError(401, "Authentication required", "unauthenticated");

    if (orgId !== null) {
      const me = await prismaUnscoped.user.findUnique({
        where: { id: req.user!.id },
        select: { twoFactorEnabled: true },
      });
      if (!me?.twoFactorEnabled)
        throw new HttpError(
          403,
          "Turn on two-factor authentication or a passkey to switch organisations",
          "two_factor_required",
        );
      const kid = await prismaUnscoped.organization.findFirst({
        where: { id: orgId, parentId: home },
        select: { id: true, status: true, name: true },
      });
      if (!kid) throw new HttpError(404, "Sub-organisation not found", "not_found");
      if (kid.status !== "ACTIVE")
        throw new HttpError(403, "Sub-organisation is suspended", "org_suspended");
    }

    await prismaUnscoped.session.updateMany({
      where: { tokenHash: hashToken(token), userId: req.user!.id, revokedAt: null },
      data: { activeOrgId: orgId },
    });

    const meta = { from: req.user!.orgId, to: orgId ?? home } as never;
    const effective = req.user!.orgId;
    for (const target of new Set([home, orgId ?? effective])) {
      req.user!.orgId = target;
      try {
        await runAsTenant(target, () =>
          writeAudit({
            actorId: req.user!.id,
            action: orgId ? "org.switch_in" : "org.switch_out",
            entityType: "Organization",
            entityId: orgId ?? effective,
            meta,
            req,
          }),
        );
      } finally {
        req.user!.orgId = effective;
      }
    }
    res.json({ activeOrgId: orgId });
  }),
);

orgRouter.get(
  "/rollup",
  asyncHandler(async (req, res) => {
    const home = req.user!.homeOrgId;
    if (req.user!.orgId !== home)
      throw new HttpError(403, "Switch back to your own organisation first", "forbidden");
    const kids = await prismaUnscoped.organization.findMany({
      where: { parentId: home },
      select: { id: true, name: true, status: true, plan: true },
      orderBy: { name: "asc" },
    });
    const rows = await Promise.all(
      kids.map(async (k) => ({
        ...k,
        users: await prismaUnscoped.user.count({ where: { orgId: k.id, active: true } }),
        tasks: await prismaUnscoped.task.count({ where: { orgId: k.id } }),
        offices: await prismaUnscoped.office.count({ where: { orgId: k.id } }),
      })),
    );
    res.json({ organizations: rows });
  }),
);

async function currentSession(req: import("express").Request) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  return prismaUnscoped.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { activeOrgId: true },
  });
}

/* ───────────── Vendor console: administrators of PROVIDER_ORG_ID only ───────────── */
orgRouter.use("/all", (req, _res, next) =>
  req.user!.isProvider
    ? next()
    : next(new HttpError(403, "Only the vendor organisation can use this", "forbidden")),
);

orgRouter.get(
  "/all",
  asyncHandler(async (_req, res) => {
    const orgs = await prismaUnscoped.organization.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        _count: { select: { users: true, tasks: true } },
        parent: { select: { name: true } },
      },
    });
    res.json({
      organizations: orgs.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        logoUrl: o.logoUrl,
        plan: o.plan,
        status: o.status,
        trialEndsAt: o.trialEndsAt,
        paidUntil: o.paidUntil,
        edition: o.edition,
        suspendedReason: o.suspendedReason,
        createdAt: o.createdAt,
        parentName: o.parent?.name ?? null,
        users: o._count.users,
        tasks: o._count.tasks,
      })),
      plans: PLAN_ORDER.map((p) => ({ key: p, ...serializeLimits(PLAN_LIMITS[p]) })),
    });
  }),
);

orgRouter.patch(
  "/all/:id",
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        plan: z.enum(["FREE", "STARTER", "BUSINESS", "ENTERPRISE"]).optional(),
        status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
        trialEndsAt: z.coerce.date().nullable().optional(),
        paidUntil: z.coerce.date().nullable().optional(),
        edition: z.enum(["EDUCATION", "BUSINESS"]).optional(),
        suspendedReason: z.string().trim().max(300).nullable().optional(),
      })
      .strict()
      .parse(req.body);
    const id = String(req.params.id);
    if (id === req.user!.orgId)
      throw new HttpError(403, "You cannot change your own organisation here", "forbidden");
    const org = await prismaUnscoped.organization.update({ where: { id }, data: input });
    await writeAudit({
      actorId: req.user!.id,
      action: "org.vendor_updated",
      entityType: "Organization",
      entityId: id,
      meta: input as never,
      req,
    });
    res.json({ organization: org });
  }),
);
