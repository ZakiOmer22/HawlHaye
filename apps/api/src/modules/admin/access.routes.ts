import { Router } from "express";
import { z } from "zod";
import {
  FEATURES,
  FEATURE_KEYS,
  PERMISSIONS,
  PERMISSION_KEYS,
  ROLES,
  ROLE_LABELS,
  defaultCan,
  featureDefault,
  featureOn,
  roleCan,
} from "@hawl/shared";
import type { FeatureKey, Role } from "@hawl/shared";
import type { Prisma } from "../../generated/prisma/client";
import { prismaUnscoped } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/async";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/rbac";
import { HttpError } from "../../middleware/errors";
import { cleanAccess, getAccess, invalidateAccess } from "../../lib/access";
import { writeAudit } from "../../lib/audit";

/** Main Admin screen data and switches: who may do what, and which parts of the product are on. */
export const accessConfigRouter = Router();
accessConfigRouter.use(requireAuth, requirePermission("access.manage"));

async function snapshot(orgId: string) {
  const cfg = await getAccess(orgId);
  return {
    roles: ROLES.map((r) => ({ role: r, label: ROLE_LABELS[r] })),
    permissions: PERMISSION_KEYS.map((k) => ({
      key: k,
      group: PERMISSIONS[k].group,
      label: PERMISSIONS[k].label,
      locked: "locked" in PERMISSIONS[k],
      byRole: Object.fromEntries(
        ROLES.map((r) => [r, { allowed: roleCan(r, k, cfg.overrides), default: defaultCan(r, k) }]),
      ),
    })),
    features: FEATURE_KEYS.map((k) => ({
      key: k,
      label: FEATURES[k],
      enabled: featureOn(cfg.features, k),
    })),
  };
}

accessConfigRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ data: await snapshot(req.user!.orgId) });
  }),
);

async function save(orgId: string, cfg: ReturnType<typeof cleanAccess>) {
  await prismaUnscoped.organization.update({
    where: { id: orgId },
    data: { access: cfg as unknown as Prisma.InputJsonValue },
  });
  invalidateAccess(orgId);
}

const permSchema = z
  .object({
    role: z.enum(ROLES as unknown as [Role, ...Role[]]),
    permission: z.enum(PERMISSION_KEYS as unknown as [string, ...string[]]),
    allowed: z.boolean(),
  })
  .strict();

accessConfigRouter.put(
  "/permissions",
  asyncHandler(async (req, res) => {
    const { role, permission, allowed } = permSchema.parse(req.body);
    const perm = permission as (typeof PERMISSION_KEYS)[number];
    if ("locked" in PERMISSIONS[perm] && role === "ADMINISTRATOR") {
      throw new HttpError(400, "This permission cannot be removed from the Main Admin.", "locked");
    }
    const orgId = req.user!.orgId;
    const cfg = cleanAccess(await getAccess(orgId));
    const row = (cfg.overrides![role] ??= {});
    if (allowed === defaultCan(role, perm))
      delete row[perm]; // back to default: keep the data small
    else row[perm] = allowed;
    if (Object.keys(row).length === 0) delete cfg.overrides![role];
    await save(orgId, cfg);
    await writeAudit({
      actorId: req.user!.id,
      action: "access.permission_changed",
      entityType: "role",
      entityId: role,
      meta: { permission, allowed },
      req,
    });
    res.json({ data: await snapshot(orgId) });
  }),
);

const featureSchema = z
  .object({ key: z.enum(FEATURE_KEYS as unknown as [string, ...string[]]), enabled: z.boolean() })
  .strict();

accessConfigRouter.put(
  "/features",
  asyncHandler(async (req, res) => {
    const { key, enabled } = featureSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const cfg = cleanAccess(await getAccess(orgId));
    // Store only what differs from the default, so new features never surprise existing colleges.
    if (enabled === featureDefault(key as FeatureKey))
      delete (cfg.features as Record<string, boolean>)[key];
    else (cfg.features as Record<string, boolean>)[key] = enabled;
    await save(orgId, cfg);
    await writeAudit({
      actorId: req.user!.id,
      action: "access.feature_changed",
      entityType: "feature",
      entityId: key,
      meta: { enabled },
      req,
    });
    res.json({ data: await snapshot(orgId) });
  }),
);

accessConfigRouter.post(
  "/reset",
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    await save(orgId, { overrides: {}, features: {} });
    await writeAudit({ actorId: req.user!.id, action: "access.reset", req });
    res.json({ data: await snapshot(orgId) });
  }),
);
