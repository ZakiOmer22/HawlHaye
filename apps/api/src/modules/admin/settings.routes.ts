// apps/api/src/modules/admin/settings.routes.ts
import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/async";
import { HttpError } from "../../middleware/errors";
import { writeAudit } from "../../lib/audit";
import crypto from "node:crypto";
import { safeFromBuffer } from "../../lib/safe-file-type";
import { requireOrgId } from "../../lib/tenant";
import { invalidateSettingsCache } from "../../middleware/settings";
import { appConfigSchema, parseAppConfig } from "../../lib/app-config";

export const settingsRouter = Router();

settingsRouter.use(requireAuth);
settingsRouter.use((req, _res, next) => {
  if (req.user?.role !== "ADMINISTRATOR") {
    return next(new HttpError(403, "SysAdmin access required.", "forbidden"));
  }
  next();
});

// Define the default matrix here in the backend
const DEFAULT_PERMISSIONS = {
  DEAN: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": true,
  },
  DEPUTY: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": true,
  },
  FACULTY_COORDINATOR: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": false,
  },
  LABS_COORDINATOR: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": false,
  },
  LAB_TECHNICIAN: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": false,
    "/review": false,
    "/dashboard": false,
    "/reports": false,
  },
};

settingsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    let settings = await prisma.systemSettings.findUnique({
      where: { orgId: requireOrgId() },
    });

    if (!settings) {
      settings = await prisma.systemSettings.create({
        data: { id: `settings_${requireOrgId()}`, orgId: requireOrgId() },
      });
    }

    // If the DB is empty, return the defaults so the frontend renders them
    const dbPerms = settings.pagePermissions as Record<string, Record<string, boolean>> | null;

    if (!dbPerms || Object.keys(dbPerms).length === 0) {
      settings = { ...settings, pagePermissions: DEFAULT_PERMISSIONS };
    }

    res.json({ data: { ...settings, appConfig: parseAppConfig(settings.appConfig) } });
  }),
);

// The form can send "" for an empty logo / colour or the full http(s) URL of an uploaded logo.
// Normalize those instead of rejecting the whole save with a bare 400.
function normalizeSettingsBody(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const b = { ...(raw as Record<string, unknown>) };
  if (typeof b.logoUrl === "string") {
    let v = b.logoUrl.trim();
    if (/^https?:\/\//i.test(v)) {
      try {
        const u = new URL(v);
        if (u.pathname.startsWith("/uploads/")) v = u.pathname;
      } catch {
        /* keep the value; validation below will report it */
      }
    }
    b.logoUrl = v === "" ? null : v;
  }
  if (typeof b.primaryColor === "string" && !/^#[0-9A-Fa-f]{6}$/.test(b.primaryColor.trim())) {
    b.primaryColor = null;
  }
  return b;
}

const updateSettingsSchema = z.object({
  universityName: z.string().min(2).max(100),
  supportEmail: z.string().email(),
  timezone: z.string().min(2),
  logoUrl: z
    .string()
    .max(400_000)
    .refine(
      (v) =>
        (v.length <= 500 && (/^https:\/\/[^\s]+$/i.test(v) || /^\/(?!\/)[^\s]*$/.test(v))) ||
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
      "logoUrl must be https, a same-origin path or an inline PNG/JPEG/WebP",
    )
    .nullable()
    .optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .nullable()
    .optional(),
  maintenanceMode: z.boolean(),
  allowRegistration: z.boolean(),
  emailNotifications: z.boolean(),
  storageLimitMb: z.number().int().min(100).max(1048576),
  enforce2FA: z.boolean(),
  maxLoginAttempts: z.number().int().min(1).max(20),
  // Session length is fixed platform-wide (env.SESSION_TTL_HOURS). Accepted for old clients, ignored.
  sessionTimeout: z.number().int().optional(),
  pagePermissions: z.record(z.string(), z.record(z.string(), z.boolean())).optional(),
  appConfig: appConfigSchema.optional(),
});

settingsRouter.put(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = updateSettingsSchema.safeParse(normalizeSettingsBody(req.body));
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const field = first?.path.join(".") || "settings";
      throw new HttpError(
        400,
        `Could not save: "${field}" - ${first?.message ?? "invalid value"}.`,
        "validation_failed",
      );
    }
    const input = parsed.data;

    const permissionsJson = input.pagePermissions
      ? (input.pagePermissions as Prisma.InputJsonValue)
      : undefined;
    const appConfigJson = input.appConfig ? (input.appConfig as Prisma.InputJsonValue) : undefined;

    // Keep the organisation profile (name + logo) in sync with the display settings.
    await prismaUnscoped.organization.update({
      where: { id: requireOrgId() },
      data: {
        name: input.universityName,
        ...(input.logoUrl !== undefined &&
        input.logoUrl !== null &&
        input.logoUrl.startsWith("data:")
          ? { logoUrl: input.logoUrl }
          : {}),
      },
    });

    const settings = await prisma.systemSettings.upsert({
      where: { orgId: requireOrgId() },
      update: {
        universityName: input.universityName,
        supportEmail: input.supportEmail,
        timezone: input.timezone,
        logoUrl: input.logoUrl,
        primaryColor: input.primaryColor,
        maintenanceMode: input.maintenanceMode,
        allowRegistration: input.allowRegistration,
        emailNotifications: input.emailNotifications,
        storageLimitMb: input.storageLimitMb,
        enforce2FA: input.enforce2FA,
        maxLoginAttempts: input.maxLoginAttempts,
        ...(permissionsJson && { pagePermissions: permissionsJson }),
        ...(appConfigJson && { appConfig: appConfigJson }),
      },
      create: {
        id: `settings_${requireOrgId()}`,
        orgId: requireOrgId(),
        universityName: input.universityName,
        supportEmail: input.supportEmail,
        timezone: input.timezone,
        logoUrl: input.logoUrl,
        primaryColor: input.primaryColor,
        maintenanceMode: input.maintenanceMode,
        allowRegistration: input.allowRegistration,
        emailNotifications: input.emailNotifications,
        storageLimitMb: input.storageLimitMb,
        enforce2FA: input.enforce2FA,
        maxLoginAttempts: input.maxLoginAttempts,
        ...(permissionsJson && { pagePermissions: permissionsJson }),
        ...(appConfigJson && { appConfig: appConfigJson }),
      },
    });

    invalidateSettingsCache(requireOrgId());

    await writeAudit({
      actorId: req.user!.id,
      action: "admin.settings_updated",
      entityType: "SystemSettings",
      entityId: settings.id,
      meta: {
        maintenanceMode: settings.maintenanceMode,
        enforce2FA: settings.enforce2FA,
        maxLoginAttempts: settings.maxLoginAttempts,
        storageLimitMb: settings.storageLimitMb,
        changedFields: Object.keys(input),
      },
      req,
    });

    res.json({ data: settings });
  }),
);

// ── LOGO UPLOAD ENDPOINT ──────────────────────────────────────

// Ensure the uploads directory exists
const uploadDir = path.join(process.cwd(), "public", "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

const LOGO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

settingsRouter.post(
  "/logo",
  upload.single("logo"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new HttpError(400, "No file uploaded", "invalid_request");
    }

    const type = await safeFromBuffer(req.file.buffer);
    const ext = type ? LOGO_EXT[type.mime] : undefined;
    if (!ext)
      throw new HttpError(400, "Only JPG, PNG and WEBP logos are allowed.", "invalid_file_type");
    const filename = `logo-${crypto.randomBytes(12).toString("hex")}${ext}`;
    await fs.promises.writeFile(path.join(uploadDir, filename), req.file.buffer);
    const logoUrl = `/uploads/${filename}`;

    await prisma.systemSettings.update({
      where: { orgId: requireOrgId() },
      data: { logoUrl },
    });

    invalidateSettingsCache(requireOrgId());

    res.json({ data: { logoUrl } });
  }),
);
