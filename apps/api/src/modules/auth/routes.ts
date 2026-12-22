// apps/api/src/modules/auth/routes.ts
import { Router } from "express";
import { randomBytes } from "node:crypto";
import { makeLimiter } from "../../lib/rate-limit";
import { passwordConfirmLimiter, authLimiter } from "../../middleware/rateLimiter";
import { loginSchema, permissionsFor, featureOn, FEATURE_KEYS } from "@hawl/shared";
import type { Role } from "@hawl/shared";
import { getAccess } from "../../lib/access";
import { z } from "zod";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { PROVIDER_ORG_ID } from "../../lib/plans";
import { orgBlockReason, blockMessage } from "../../lib/billing";
import { hashPassword, verifyPassword } from "../../lib/password";
import { passwordSchema } from "../../lib/password-policy";
import { generateToken, hashToken } from "../../lib/tokens";
import {
  setSessionCookie,
  clearSessionCookie,
  SESSION_COOKIE,
  setCsrfCookie,
  clearCsrfCookie,
} from "../../lib/cookies";
import { writeAudit } from "../../lib/audit";
import { asyncHandler } from "../../middleware/async";
import { requireAuth, blockWhileImpersonating } from "../../middleware/auth";
import { HttpError } from "../../middleware/errors";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { logSecurityEvent } from "../../lib/security";
import { sendPasswordReset } from "../../lib/mailer";
import { authenticator, qrcodeLib } from "../../lib/otp";
import { passkeysRouter } from "./passkeys";
import { encryptSecret } from "../../lib/secret-box";
import { verifyTotpOnce } from "../../lib/totp";
import { ensure2FAGraceStarted, compute2FAStatus } from "../../lib/twofa";
import { generateBackupCodes, consumeBackupCode, countUnusedCodes } from "../../lib/backup-codes";
import { getSystemSettings } from "../../middleware/settings";
import { require2FAForHighRisk } from "../../middleware/require2FA";

export const authRouter = Router();

const IMPERSONATION_TTL_MS = 60 * 60 * 1000;
const IMPERSONATOR_COOKIE = "impersonator_token";

const loginLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 100,
  message: "Too many attempts. Try again later.",
});

const changePasswordLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 5,
  message: "Too many attempts. Try again later.",
});

const forgotPasswordLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 3,
  message: "Too many attempts. Try again later.",
});

// Per-EMAIL limit (on top of the per-IP one) so rotating IPs cannot flood one inbox.
const forgotPasswordEmailLimiter = makeLimiter({
  windowMs: 60 * 60_000,
  max: 3,
  message: "Too many attempts. Try again later.",
  keyFromBody: "email",
});

// Rate limiter for 2FA attempts
const twoFactorLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  message: "Too many 2FA attempts. Try again later.",
});

// ── Settings-aware helpers ──────────────────────────────────

type SystemSettings = Awaited<ReturnType<typeof getSystemSettings>>;

function sessionTtlMs(settings: SystemSettings): number {
  // Fixed platform-wide: env.SESSION_TTL_HOURS. The per-org setting was retired.
  void settings;
  return env.SESSION_TTL_HOURS * 3_600_000;
}

const DEFAULT_MATRIX = {
  DEAN: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": true,
    "/admin/users": true,
    "/admin/offices": true,
    "/admin/categories": true,
    "/admin/audit": true,
    "/support": true,
  },
  DEPUTY: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": true,
    "/admin/users": true,
    "/admin/offices": true,
    "/admin/categories": true,
    "/admin/audit": true,
    "/support": true,
  },
  FACULTY_COORDINATOR: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": false,
    "/admin/users": false,
    "/admin/offices": false,
    "/admin/categories": false,
    "/admin/audit": false,
    "/support": true,
  },
  LABS_COORDINATOR: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": true,
    "/review": true,
    "/dashboard": true,
    "/reports": false,
    "/admin/users": false,
    "/admin/offices": false,
    "/admin/categories": false,
    "/admin/audit": false,
    "/support": true,
  },
  OFFICE_ADMIN: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": false,
    "/review": false,
    "/dashboard": false,
    "/reports": false,
    "/admin/users": true,
    "/admin/offices": false,
    "/admin/categories": false,
    "/admin/audit": false,
    "/support": true,
  },
  LAB_TECHNICIAN: {
    "/board": true,
    "/my-tasks": true,
    "/delegations": false,
    "/review": false,
    "/dashboard": false,
    "/reports": false,
    "/admin/users": false,
    "/admin/offices": false,
    "/admin/categories": false,
    "/admin/audit": false,
    "/support": true,
  },
};

function permissionMapFor(settings: SystemSettings, role: string): Record<string, boolean> {
  const dbPermissions =
    (settings?.pagePermissions as Record<string, Record<string, boolean>> | null) || {};
  const dbRolePerms = dbPermissions[role] || {};
  const defaultRolePerms = DEFAULT_MATRIX[role as keyof typeof DEFAULT_MATRIX] || {};
  return { ...defaultRolePerms, ...dbRolePerms };
}

// FIX: universityName was missing, so the frontend header had no name to display.
function brandingOf(settings: SystemSettings) {
  return {
    universityName: settings?.universityName ?? null,
    logoUrl: settings?.logoUrl ?? null,
    primaryColor: settings?.primaryColor ?? null,
  };
}

function lockoutMinutesFor(attempts: number, role: string, threshold: number): number {
  if (attempts < threshold) return 0;
  const isLeadershipRole = role === "DEAN" || role === "DEPUTY" || role === "ADMINISTRATOR";
  let minutes: number;
  if (attempts === threshold) minutes = 5;
  else if (attempts === threshold + 1) minutes = 15;
  else minutes = 30;
  // Hard cap for EVERY role: anyone who knows an email could otherwise lock that person out for
  // hours. Brute force is still slowed by the progressive delay + the per-IP auth limiter.
  void isLeadershipRole;
  return Math.min(minutes, 30);
}

// A REAL argon2 hash (computed once) so unknown-user logins cost the same as real ones.
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHashPromise;
}

// ── LOGIN (Enumeration Safe) ────────────────────────────────

authRouter.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    // Optional workspace binding (two-step login): the account must belong to the picked workspace.
    const { workspace, ...credentials } = (req.body ?? {}) as Record<string, unknown>;
    const input = loginSchema.parse(credentials);
    const slug = typeof workspace === "string" ? workspace.toLowerCase().slice(0, 60) : null;

    let user = await prisma.user.findUnique({ where: { email: input.email } });
    if (user && slug) {
      const w = await prismaUnscoped.organization.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!w || w.id !== user.orgId) user = null; // same answer as an unknown account: no cross-org probing
    }
    const settings = await getSystemSettings(user?.orgId);

    if (!user || !user.passwordHash) {
      await verifyPassword(await getDummyHash(), input.password); // equalise timing
      // Security log only: writing an audit row per unknown email would let anyone flood the table.
      logSecurityEvent("LOGIN_FAILED", {
        email: input.email,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        reason: "unknown_user",
      });
      throw new HttpError(401, "Invalid email or password", "invalid_credentials");
    }

    // Locked accounts are rejected BEFORE the password is looked at, with the same answer for a
    // right and a wrong password: no guessing oracle, and attempts while locked don't extend it.
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await verifyPassword(await getDummyHash(), input.password);
      logSecurityEvent("LOGIN_LOCKED", { userId: user.id, email: user.email, ip: req.ip });
      throw new HttpError(403, "Account locked. Try again later.", "account_locked");
    }

    const ok = await verifyPassword(user.passwordHash, input.password);

    if (!ok) {
      const newFailedCount = user.failedLoginCount + 1;
      const threshold = settings?.maxLoginAttempts ?? env.LOGIN_MAX_ATTEMPTS;
      const lockoutMinutes = lockoutMinutesFor(newFailedCount, user.role, threshold);
      const lockedUntil =
        lockoutMinutes > 0 ? new Date(Date.now() + lockoutMinutes * 60_000) : null;

      if (lockoutMinutes > 0) {
        logger.warn(
          { email: user.email, ip: req.ip, attempts: newFailedCount, lockoutMinutes },
          "SECURITY ALERT: account locked after repeated failures",
        );
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: newFailedCount, lockedUntil },
      });
      await writeAudit({
        actorId: user.id,
        action: lockoutMinutes > 0 ? "auth.login_locked" : "auth.login_failed",
        entityType: "User",
        entityId: user.id,
        req,
      });
      logSecurityEvent("LOGIN_FAILED", {
        userId: user.id,
        email: user.email,
        ip: req.ip,
        attempts: newFailedCount,
        lockoutMinutes,
      });

      throw new HttpError(401, "Invalid email or password", "invalid_credentials");
    }

    // Correct password: now report a deactivated account
    if (!user.active) {
      logSecurityEvent("LOGIN_FAILED", {
        userId: user.id,
        email: user.email,
        ip: req.ip,
        reason: "deactivated",
      });
      throw new HttpError(403, "Account deactivated", "forbidden");
    }

    {
      const org = await prismaUnscoped.organization.findUnique({
        where: { id: user.orgId },
        select: {
          id: true,
          status: true,
          paidUntil: true,
          access: true,
          parent: { select: { id: true, status: true, paidUntil: true, access: true } },
        },
      });
      const isProvider = user.orgId === PROVIDER_ORG_ID && user.role === "ADMINISTRATOR";
      const reason = !org
        ? "suspended"
        : (orgBlockReason(org) ?? (org.parent ? orgBlockReason(org.parent) : null));
      if (!isProvider && reason) {
        logSecurityEvent("LOGIN_FAILED", {
          userId: user.id,
          email: user.email,
          ip: req.ip,
          reason,
        });
        throw new HttpError(403, blockMessage(reason), "org_suspended");
      }
    }

    if (user.twoFactorEnabled) {
      const tempToken = generateToken();
      const expiresAt = new Date(Date.now() + 5 * 60_000);

      // Housekeeping: drop expired challenges so the table cannot grow without bound.
      await prisma.twoFactorChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      await prisma.twoFactorChallenge.create({
        data: { userId: user.id, tokenHash: hashToken(tempToken), expiresAt },
      });

      return res.json({ data: { requires2FA: true, tempToken } });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    await ensure2FAGraceStarted(
      prisma as unknown as import("../../generated/prisma/client").PrismaClient,
      user.id,
    );

    const token = generateToken();
    const expiresAt = new Date(Date.now() + sessionTtlMs(settings));

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt,
        ip: req.ip,
        userAgent: req.get("user-agent"),
      },
    });

    await writeAudit({
      actorId: user.id,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      req,
    });
    logSecurityEvent("LOGIN_SUCCESS", {
      userId: user.id,
      email: user.email,
      role: user.role,
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });

    const csrfToken = randomBytes(32).toString("hex");
    setSessionCookie(res, token, expiresAt);
    setCsrfCookie(res, csrfToken);

    res.json({
      data: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        officeId: user.officeId,
        mustChangePassword: user.mustChangePassword,
        csrfToken,
        permissions: permissionMapFor(settings, user.role),
        branding: brandingOf(settings),
      },
    });
  }),
);

// ── LOGOUT (unchanged) ──────────────────────────────────────

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
      if (session && !session.revokedAt) {
        await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
        await writeAudit({
          actorId: session.userId,
          action: "auth.logout",
          entityType: "User",
          entityId: session.userId,
          req,
        });
        logSecurityEvent("LOGOUT", { userId: session.userId, ip: req.ip });
      }
    }
    clearSessionCookie(res);
    clearCsrfCookie(res);
    // Never leave a stashed administrator session behind after an (impersonated) logout.
    res.clearCookie(IMPERSONATOR_COOKIE, { path: "/" });
    res.status(204).end();
  }),
);

// ── CHANGE PASSWORD (unchanged) ─────────────────────────────

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: passwordSchema,
  })
  .strict();

authRouter.post(
  "/change-password",
  requireAuth,
  blockWhileImpersonating,
  changePasswordLimiter,
  asyncHandler(async (req, res) => {
    const input = changePasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !user.passwordHash)
      throw new HttpError(400, "No password set on this account", "invalid_request");

    const ok = await verifyPassword(user.passwordHash, input.currentPassword);
    if (!ok) {
      logSecurityEvent("LOGIN_FAILED", {
        userId: user.id,
        email: user.email,
        ip: req.ip,
        reason: "change_password_bad_current",
      });
      throw new HttpError(401, "Current password is incorrect", "invalid_credentials");
    }

    if (input.newPassword === input.currentPassword) {
      throw new HttpError(
        400,
        "New password must be different from the current password",
        "invalid_request",
      );
    }

    const newHash = await hashPassword(input.newPassword);
    const currentToken = req.cookies?.[SESSION_COOKIE];
    const currentHash = currentToken ? hashToken(currentToken) : null;

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash, passwordChangedAt: new Date(), mustChangePassword: false },
      }),
      prisma.session.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
          ...(currentHash ? { NOT: { tokenHash: currentHash } } : {}),
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    await writeAudit({
      actorId: user.id,
      action: "auth.password_changed",
      entityType: "User",
      entityId: user.id,
      req,
    });
    logSecurityEvent("PASSWORD_CHANGED", { userId: user.id, email: user.email, ip: req.ip });

    res.status(204).end();
  }),
);

// ── FORGOT PASSWORD (unchanged) ─────────────────────────────

const forgotPasswordSchema = z.object({ email: z.string().email().max(254) }).strict();

authRouter.post(
  "/forgot-password",
  forgotPasswordLimiter,
  forgotPasswordEmailLimiter,
  asyncHandler(async (req, res) => {
    const { email } = forgotPasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });

    if (user && user.active) {
      await prisma.passwordReset.updateMany({
        where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });

      const token = generateToken();
      const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);

      await prisma.passwordReset.create({
        data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
      });

      // Not awaited: a real account must answer as fast as an unknown one (no timing oracle).
      void sendPasswordReset(user.email, token).catch((err) => {
        logger.error({ err, email: user.email }, "password reset delivery failed");
      });

      logSecurityEvent("PASSWORD_RESET_REQUESTED", {
        userId: user.id,
        email: user.email,
        ip: req.ip,
      });
    }

    res.status(204).end();
  }),
);

// ── RESET PASSWORD (unchanged) ──────────────────────────────

const resetPasswordSchema = z
  .object({
    token: z.string().min(32).max(200),
    password: passwordSchema,
  })
  .strict();

authRouter.post(
  "/reset-password",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = resetPasswordSchema.parse(req.body);
    const reset = await prisma.passwordReset.findUnique({
      where: { tokenHash: hashToken(input.token) },
    });

    if (!reset || reset.usedAt || reset.expiresAt.getTime() < Date.now()) {
      throw new HttpError(400, "Invalid or expired reset token", "invalid_token");
    }

    const newHash = await hashPassword(input.password);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: reset.userId },
        data: {
          passwordHash: newHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      }),
      prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
      prisma.session.updateMany({
        where: { userId: reset.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      // A reset must also cut off anything an attacker could have enrolled with the old password:
      // passkeys (password-less login) and pending 2FA / passkey challenges.
      prisma.passkey.deleteMany({ where: { userId: reset.userId } }),
      prisma.twoFactorChallenge.deleteMany({ where: { userId: reset.userId } }),
      prisma.passkeyChallenge.deleteMany({ where: { userId: reset.userId } }),
    ]);

    await writeAudit({
      actorId: reset.userId,
      action: "auth.password_reset",
      entityType: "User",
      entityId: reset.userId,
      req,
    });
    logSecurityEvent("PASSWORD_RESET_COMPLETED", { userId: reset.userId, ip: req.ip });

    res.status(204).end();
  }),
);

// ── ACCEPT INVITE ───────────────────────────────────────────

const acceptInviteSchema = z
  .object({
    token: z.string().min(32),
    password: passwordSchema,
    fullName: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

authRouter.post(
  "/invite/accept",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = acceptInviteSchema.parse(req.body);
    const settings = await getSystemSettings();

    const invite = await prisma.invite.findUnique({ where: { tokenHash: hashToken(input.token) } });
    if (!invite) throw new HttpError(400, "Invite not found", "invalid_invite");
    if (invite.acceptedAt) throw new HttpError(400, "Invite already used", "invalid_invite");
    if (invite.revokedAt) throw new HttpError(400, "Invite revoked", "invalid_invite");
    if (invite.expiresAt.getTime() < Date.now())
      throw new HttpError(400, "Invite expired", "invalid_invite");

    const passwordHash = await hashPassword(input.password);

    const user = await prisma.$transaction(async (tx) => {
      // Atomic claim: two concurrent accepts cannot both succeed.
      const claimed = await tx.invite.updateMany({
        where: { id: invite.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new HttpError(400, "Invite already used", "invalid_invite");

      const created = await tx.user.upsert({
        where: { email: invite.email },
        create: {
          orgId: invite.orgId,
          email: invite.email,
          fullName: input.fullName ?? invite.email.split("@")[0],
          passwordHash,
          role: invite.role,
          officeId: invite.officeId,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
        },
        update: {
          passwordHash,
          role: invite.role,
          officeId: invite.officeId,
          active: true,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      return created;
    });

    const token = generateToken();
    const expiresAt = new Date(Date.now() + sessionTtlMs(settings));

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt,
        ip: req.ip,
        userAgent: req.get("user-agent"),
      },
    });

    await writeAudit({
      actorId: user.id,
      action: "auth.invite_accepted",
      entityType: "User",
      entityId: user.id,
      req,
    });
    logSecurityEvent("INVITE_ACCEPTED", { userId: user.id, email: user.email, ip: req.ip });

    const csrfToken = randomBytes(32).toString("hex");
    setSessionCookie(res, token, expiresAt);
    setCsrfCookie(res, csrfToken);

    res.status(201).json({
      data: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        officeId: user.officeId,
        csrfToken,
        permissions: permissionMapFor(settings, user.role),
        branding: brandingOf(settings),
      },
    });
  }),
);

// ── ME ──────────────────────────────────────────────────────

// Lock screen: re-check the signed-in person's password without creating a new session.
authRouter.post(
  "/unlock",
  requireAuth,
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { password } = z
      .object({ password: z.string().min(1).max(200) })
      .strict()
      .parse(req.body);
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { passwordHash: true },
    });
    const ok = user?.passwordHash ? await verifyPassword(user.passwordHash, password) : false;
    if (!ok) throw new HttpError(401, "Wrong password", "invalid_credentials");
    res.json({ data: { ok: true } });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    await ensure2FAGraceStarted(
      prisma as unknown as Parameters<typeof ensure2FAGraceStarted>[0],
      req.user!.id,
    );

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        officeId: true,
        mustChangePassword: true,
        twoFactorEnabled: true,
        twoFAExemptUntil: true,
        createdAt: true,
        lastLoginAt: true,
      },
    });
    if (!user) throw new HttpError(404, "User not found", "not_found");

    const token = req.cookies?.[SESSION_COOKIE];
    const session = token
      ? await prisma.session.findUnique({
          where: { tokenHash: hashToken(token) },
          select: { impersonatedById: true },
        })
      : null;

    let impersonatedBy: { id: string; fullName: string } | null = null;
    if (session?.impersonatedById) {
      impersonatedBy = await prisma.user.findUnique({
        where: { id: session.impersonatedById },
        select: { id: true, fullName: true },
      });
    }

    const twoFAStatus = compute2FAStatus(user);
    const settings = await getSystemSettings(req.user!.orgId);
    const access = await getAccess(req.user!.orgId);
    const org = await prismaUnscoped.organization.findUnique({
      where: { id: req.user!.orgId },
      select: {
        name: true,
        slug: true,
        logoUrl: true,
        plan: true,
        edition: true,
        roleLabels: true,
        paidUntil: true,
        trialEndsAt: true,
      },
    });

    res.json({
      data: {
        isProvider: req.user!.isProvider,
        organization: org,
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        officeId: user.officeId,
        mustChangePassword: user.mustChangePassword,
        twoFactorEnabled: user.twoFactorEnabled,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        impersonatedBy,
        twoFAStatus,
        permissions: permissionMapFor(settings, user.role),
        can: permissionsFor(user.role as Role, access.overrides),
        features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, featureOn(access.features, k)])),
        branding: brandingOf(settings),
      },
    });
  }),
);

// ── IMPERSONATE (unchanged) ─────────────────────────────────

authRouter.post(
  "/impersonate/:userId",
  requireAuth,
  blockWhileImpersonating,
  require2FAForHighRisk,
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    if (actor.role !== "ADMINISTRATOR" && actor.role !== "DEAN")
      throw new HttpError(403, "Only administrators and deans can impersonate users", "forbidden");

    const targetId = req.params.userId;
    if (targetId === actor.id)
      throw new HttpError(400, "You cannot impersonate yourself", "invalid_request");

    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw new HttpError(404, "User not found", "not_found");
    if (!target.active) throw new HttpError(400, "Target user is deactivated", "invalid_request");
    if (target.role === "ADMINISTRATOR" || target.role === "DEAN")
      throw new HttpError(403, "You cannot impersonate another administrator or dean", "forbidden");

    const currentToken = req.cookies?.[SESSION_COOKIE];
    if (!currentToken) throw new HttpError(401, "No session", "unauthenticated");

    const currentSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(currentToken) },
    });
    if (!currentSession || currentSession.revokedAt || currentSession.expiresAt < new Date())
      throw new HttpError(401, "Session expired", "unauthenticated");
    if (currentSession.impersonatedById)
      throw new HttpError(
        400,
        "You are already impersonating. Return to your admin session first.",
        "invalid_request",
      );

    const newToken = generateToken();
    const newExpiresAt = new Date(Date.now() + IMPERSONATION_TTL_MS);

    await prisma.session.create({
      data: {
        userId: target.id,
        tokenHash: hashToken(newToken),
        expiresAt: newExpiresAt,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        impersonatedById: actor.id,
      },
    });

    res.cookie(IMPERSONATOR_COOKIE, currentToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      expires: currentSession.expiresAt,
      path: "/",
    });

    const csrfToken = randomBytes(32).toString("hex");
    setSessionCookie(res, newToken, newExpiresAt);
    setCsrfCookie(res, csrfToken);

    await writeAudit({
      actorId: actor.id,
      action: "auth.impersonate_start",
      entityType: "User",
      entityId: target.id,
      meta: { targetEmail: target.email, targetRole: target.role },
      req,
    });
    logSecurityEvent("IMPERSONATION_STARTED", {
      userId: actor.id,
      targetId: target.id,
      email: target.email,
      ip: req.ip,
    });

    res.json({ data: { target: { id: target.id, fullName: target.fullName, role: target.role } } });
  }),
);

// ── IMPERSONATION STOP (unchanged) ──────────────────────────

authRouter.post(
  "/impersonation/stop",
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentToken = req.cookies?.[SESSION_COOKIE];
    if (!currentToken) throw new HttpError(401, "No session", "unauthenticated");

    const currentSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(currentToken) },
      include: { user: true },
    });
    if (!currentSession || !currentSession.impersonatedById)
      throw new HttpError(400, "You are not currently impersonating", "invalid_request");

    const adminToken = req.cookies?.[IMPERSONATOR_COOKIE];
    if (!adminToken)
      throw new HttpError(
        400,
        "Impersonator session not found. Please log in again.",
        "unauthenticated",
      );

    const adminSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(adminToken) },
      include: { user: true },
    });
    if (!adminSession || adminSession.revokedAt || adminSession.expiresAt < new Date())
      throw new HttpError(401, "Admin session expired. Please log in again.", "unauthenticated");

    await prisma.session.update({
      where: { id: currentSession.id },
      data: { revokedAt: new Date() },
    });

    const csrfToken = randomBytes(32).toString("hex");
    setSessionCookie(res, adminToken, adminSession.expiresAt);
    setCsrfCookie(res, csrfToken);
    res.clearCookie(IMPERSONATOR_COOKIE, { path: "/" });

    await writeAudit({
      actorId: adminSession.userId,
      action: "auth.impersonate_stop",
      entityType: "User",
      entityId: currentSession.userId,
      meta: { targetEmail: currentSession.user.email },
      req,
    });
    logSecurityEvent("IMPERSONATION_STOPPED", {
      userId: adminSession.userId,
      targetId: currentSession.userId,
      email: currentSession.user.email,
      ip: req.ip,
    });

    res.json({ data: { success: true } });
  }),
);

// ── SESSIONS (unchanged) ────────────────────────────────────

authRouter.get(
  "/sessions",
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessions = await prisma.session.findMany({
      where: { userId: req.user!.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true },
    });
    res.json({ data: sessions });
  }),
);

authRouter.delete(
  "/sessions/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await prisma.session.findUnique({ where: { id: req.params.id } });
    if (!session || session.userId !== req.user!.id)
      throw new HttpError(404, "Session not found", "not_found");
    await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    logSecurityEvent("SESSION_REVOKED", { userId: req.user!.id, targetId: session.id, ip: req.ip });
    res.status(204).end();
  }),
);

// ── 2FA helpers ─────────────────────────────────────────────

const MAX_2FA_ATTEMPTS = 5;

const passwordOnlySchema = z.object({ password: z.string().min(1).max(200) }).strict();

const secondFactorSchema = z
  .object({
    password: z.string().min(1).max(200),
    /** Current authenticator code, or an unused backup code when isBackupCode is true. */
    token: z.string().trim().min(6).max(20),
    isBackupCode: z.boolean().optional(),
  })
  .strict();

const verifyCodeSchema = z.object({ token: z.string().trim().min(6).max(10) }).strict();

/** Password + a valid current second factor: required to weaken or reset 2FA. */
async function assertPasswordAndSecondFactor(
  userId: string,
  input: z.infer<typeof secondFactorSchema>,
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.passwordHash) throw new HttpError(400, "User not found", "not_found");

  const okPassword = await verifyPassword(user.passwordHash, input.password);
  if (!okPassword) {
    logSecurityEvent("LOGIN_FAILED", {
      userId: user.id,
      email: user.email,
      reason: "2fa_management_bad_password",
    });
    throw new HttpError(401, "Incorrect password", "invalid_credentials");
  }

  if (user.twoFactorEnabled && user.twoFactorSecret) {
    const okFactor = input.isBackupCode
      ? await consumeBackupCode(user.id, input.token)
      : await verifyTotpOnce(user.id, user.twoFactorSecret, input.token);
    if (!okFactor) throw new HttpError(400, "Invalid code", "invalid_token");
  }
}

// ── 2FA SETUP (Requires Password) ───────────────────────────

authRouter.post(
  "/2fa/setup",
  requireAuth,
  blockWhileImpersonating,
  passwordConfirmLimiter,
  asyncHandler(async (req, res) => {
    const { password } = passwordOnlySchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !user.passwordHash)
      throw new HttpError(400, "User not found or no password set", "not_found");

    // Never silently replace (and thereby disable) an active authenticator.
    if (user.twoFactorEnabled) {
      throw new HttpError(
        409,
        "Two-factor authentication is already enabled. Disable it first to set up a new device.",
        "conflict",
      );
    }

    const isValid = await verifyPassword(user.passwordHash, password);
    if (!isValid) {
      logSecurityEvent("LOGIN_FAILED", {
        userId: user.id,
        email: user.email,
        ip: req.ip,
        reason: "2fa_setup_bad_password",
      });
      throw new HttpError(401, "Incorrect password", "invalid_credentials");
    }

    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user.email, "HAWLHAYE", secret);
    const qrCodeUrl = await qrcodeLib.toDataURL(otpauth);

    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorSecret: encryptSecret(secret), twoFactorEnabled: false },
    });

    res.json({ data: { secret, qrCodeUrl } });
  }),
);

// ── 2FA VERIFY (finishes enrolment) ─────────────────────────

authRouter.post(
  "/2fa/verify",
  requireAuth,
  blockWhileImpersonating,
  twoFactorLimiter,
  asyncHandler(async (req, res) => {
    const { token } = verifyCodeSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !user.twoFactorSecret)
      throw new HttpError(400, "2FA not set up", "invalid_request");

    const isValid = await verifyTotpOnce(user.id, user.twoFactorSecret, token);
    if (!isValid) throw new HttpError(400, "Invalid code", "invalid_token");

    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorEnabled: true, twoFAExemptUntil: null },
    });

    const backupCodes = await generateBackupCodes(user.id);

    await writeAudit({
      actorId: user.id,
      action: "auth.2fa_enabled",
      entityType: "User",
      entityId: user.id,
      req,
    });
    logSecurityEvent("2FA_ENABLED", { userId: user.id, ip: req.ip });

    res.json({ data: { success: true, backupCodes } });
  }),
);

// ── 2FA DISABLE (password + current code) ───────────────────

authRouter.post(
  "/2fa/disable",
  requireAuth,
  blockWhileImpersonating,
  passwordConfirmLimiter,
  asyncHandler(async (req, res) => {
    const input = secondFactorSchema.parse(req.body);
    const userId = req.user!.id;
    await assertPasswordAndSecondFactor(userId, input);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorLastStep: null },
      }),
      prisma.backupCode.deleteMany({ where: { userId } }),
    ]);

    await writeAudit({
      actorId: userId,
      action: "auth.2fa_disabled",
      entityType: "User",
      entityId: userId,
      req,
    });
    logSecurityEvent("2FA_DISABLED", { userId, ip: req.ip });

    res.json({ data: { success: true } });
  }),
);

// ── BACKUP CODES ────────────────────────────────────────────

authRouter.get(
  "/2fa/backup-codes",
  requireAuth,
  asyncHandler(async (req, res) => {
    const remaining = await countUnusedCodes(req.user!.id);
    res.json({ data: { remaining, total: 10 } });
  }),
);

authRouter.post(
  "/2fa/backup-codes/regenerate",
  requireAuth,
  blockWhileImpersonating,
  passwordConfirmLimiter,
  asyncHandler(async (req, res) => {
    const input = secondFactorSchema.parse(req.body);
    const userId = req.user!.id;

    const current = await prisma.user.findUnique({
      where: { id: userId },
      select: { twoFactorEnabled: true },
    });
    if (!current?.twoFactorEnabled)
      throw new HttpError(400, "2FA is not enabled", "invalid_request");

    await assertPasswordAndSecondFactor(userId, input);
    const codes = await generateBackupCodes(userId);

    await writeAudit({
      actorId: userId,
      action: "auth.2fa_backup_codes_regenerated",
      entityType: "User",
      entityId: userId,
      req,
    });
    logSecurityEvent("2FA_BACKUP_CODES_REGENERATED", { userId, ip: req.ip });

    res.json({ data: { backupCodes: codes } });
  }),
);

// ── 2FA AUTHENTICATE (Rate Limited, attempt-capped per challenge) ──

const authenticate2FASchema = z
  .object({
    code: z.string().trim().min(6).max(20),
    tempToken: z.string().min(32).max(200),
    isBackupCode: z.boolean().optional(),
  })
  .strict();

authRouter.post(
  "/2fa/authenticate",
  twoFactorLimiter,
  asyncHandler(async (req, res) => {
    const { code, tempToken, isBackupCode } = authenticate2FASchema.parse(req.body);

    const settings = await getSystemSettings();

    const challenge = await prisma.twoFactorChallenge.findUnique({
      where: { tokenHash: hashToken(tempToken) },
      include: { user: true },
    });

    if (!challenge || challenge.expiresAt < new Date()) {
      throw new HttpError(401, "2FA session expired. Please log in again.", "unauthenticated");
    }

    // The account may have been deactivated or locked since the password step.
    const u = challenge.user;
    if (!u.active || (u.lockedUntil && u.lockedUntil.getTime() > Date.now())) {
      await prisma.twoFactorChallenge.delete({ where: { id: challenge.id } }).catch(() => {});
      throw new HttpError(401, "2FA session expired. Please log in again.", "unauthenticated");
    }

    // Atomically spend one attempt BEFORE checking the code, so parallel guesses can't exceed the cap.
    const spent = await prisma.twoFactorChallenge.updateMany({
      where: { id: challenge.id, attempts: { lt: MAX_2FA_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (spent.count !== 1) {
      await prisma.twoFactorChallenge.delete({ where: { id: challenge.id } }).catch(() => {});
      logSecurityEvent("LOGIN_FAILED", {
        userId: u.id,
        email: u.email,
        ip: req.ip,
        reason: "2fa_attempts_exhausted",
      });
      throw new HttpError(401, "Too many incorrect codes. Please log in again.", "unauthenticated");
    }

    let isValid = false;
    let usedBackupCode = false;

    if (isBackupCode === true) {
      isValid = await consumeBackupCode(u.id, code);
      usedBackupCode = isValid;
    } else if (u.twoFactorSecret) {
      isValid = await verifyTotpOnce(u.id, u.twoFactorSecret, code);
    }

    if (!isValid) {
      logSecurityEvent("LOGIN_FAILED", {
        userId: u.id,
        email: u.email,
        ip: req.ip,
        reason: "2fa_bad_code",
      });
      throw new HttpError(400, "Invalid code", "invalid_token");
    }

    await prisma.twoFactorChallenge.delete({ where: { id: challenge.id } });
    await prisma.user.update({
      where: { id: u.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const sessionToken = generateToken();
    const expiresAt = new Date(Date.now() + sessionTtlMs(settings));

    await prisma.session.create({
      data: {
        userId: challenge.user.id,
        tokenHash: hashToken(sessionToken),
        expiresAt,
        ip: req.ip,
        userAgent: req.get("user-agent"),
      },
    });

    await writeAudit({
      actorId: challenge.user.id,
      action: usedBackupCode ? "auth.2fa_backup_code_used" : "auth.login",
      entityType: "User",
      entityId: challenge.user.id,
      req,
    });
    logSecurityEvent("LOGIN_SUCCESS", {
      userId: challenge.user.id,
      email: challenge.user.email,
      role: challenge.user.role,
      ip: req.ip,
      userAgent: req.get("user-agent"),
      method: usedBackupCode ? "backup_code" : "totp",
    });

    const csrfToken = randomBytes(32).toString("hex");
    setSessionCookie(res, sessionToken, expiresAt);
    setCsrfCookie(res, csrfToken);

    res.json({
      data: {
        id: challenge.user.id,
        email: challenge.user.email,
        fullName: challenge.user.fullName,
        role: challenge.user.role,
        officeId: challenge.user.officeId,
        mustChangePassword: challenge.user.mustChangePassword,
        csrfToken,
        usedBackupCode,
        permissions: permissionMapFor(settings, challenge.user.role),
        branding: brandingOf(settings),
      },
    });
  }),
);

// ── ONBOARDING (unchanged) ──────────────────────────────────

authRouter.get(
  "/onboarding",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { onboardingCompletedAt: true },
    });
    res.json({ data: { completed: user?.onboardingCompletedAt !== null } });
  }),
);

authRouter.post(
  "/onboarding/complete",
  requireAuth,
  asyncHandler(async (req, res) => {
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { onboardingCompletedAt: new Date() },
    });
    res.status(204).end();
  }),
);

authRouter.use("/passkeys", passkeysRouter);
