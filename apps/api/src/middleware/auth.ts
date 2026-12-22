import type { RequestHandler } from "express";
import { prisma, prismaUnscoped } from "../lib/prisma";
import { hashToken } from "../lib/tokens";
import { SESSION_COOKIE } from "../lib/cookies";
import { env } from "../config/env";
import { tenantStore } from "../lib/tenant";
import { PROVIDER_ORG_ID } from "../lib/plans";
import { orgBlockReason, blockMessage } from "../lib/billing";
import { asyncHandler } from "./async";
import { HttpError } from "./errors";

const PASSWORD_ROTATION_ALLOWED = [
  "/api/v1/auth/change-password",
  "/api/v1/auth/logout",
  "/api/v1/auth/me",
];

export const requireAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) throw new HttpError(401, "Authentication required", "unauthenticated");

  // Allowlist, not blocklist: the password hash, 2FA secret and reset-token columns are never even
  // loaded into the request context, so no handler can leak them by accident.
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      revokedAt: true,
      expiresAt: true,
      lastSeenAt: true,
      impersonatedById: true,
      activeOrgId: true,
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          officeId: true,
          active: true,
          mustChangePassword: true,
          orgId: true,
          organization: {
            select: {
              id: true,
              status: true,
              paidUntil: true,
              access: true,
              parent: { select: { id: true, status: true, paidUntil: true, access: true } },
            },
          },
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
    throw new HttpError(401, "Session expired or invalid", "unauthenticated");
  }
  if (!session.user.active) {
    throw new HttpError(403, "Account deactivated", "forbidden");
  }
  const isProvider =
    session.user.orgId === PROVIDER_ORG_ID && session.user.role === "ADMINISTRATOR";
  let org = session.user.organization;

  // Parent-org switcher: active org lives on the session row, re-validated every request.
  let effectiveOrgId = session.user.orgId;
  if (
    session.activeOrgId &&
    !isProvider &&
    session.user.role === "ADMINISTRATOR" &&
    !session.impersonatedById
  ) {
    const child = await prismaUnscoped.organization.findFirst({
      where: { id: session.activeOrgId, parentId: session.user.orgId },
      select: {
        id: true,
        status: true,
        paidUntil: true,
        access: true,
        parent: { select: { id: true, status: true, paidUntil: true, access: true } },
      },
    });
    if (child) {
      effectiveOrgId = child.id;
      org = child;
    }
  }
  if (!isProvider) {
    const reason = orgBlockReason(org) ?? (org.parent ? orgBlockReason(org.parent) : null);
    if (reason) throw new HttpError(403, blockMessage(reason), "org_suspended");
  }

  const idleMs = env.IDLE_TIMEOUT_MINUTES * 60_000;
  if (session.lastSeenAt.getTime() + idleMs < Date.now()) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    throw new HttpError(401, "Session expired due to inactivity", "session_idle");
  }

  if (session.lastSeenAt.getTime() < Date.now() - 60_000) {
    prisma.session
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => {
        /* best-effort heartbeat */
      });
  }

  req.user = {
    id: session.user.id,
    email: session.user.email,
    role: session.user.role,
    officeId: session.user.officeId,
    orgId: effectiveOrgId,
    homeOrgId: session.user.orgId,
    isProvider,
    impersonatedById: session.impersonatedById ?? null,
  };

  if (session.user.mustChangePassword) {
    const p = req.originalUrl.split("?")[0];
    const allowed = PASSWORD_ROTATION_ALLOWED.includes(p) || p.startsWith("/api/v1/auth/sessions");
    if (!allowed) {
      throw new HttpError(403, "Password change required", "password_change_required");
    }
  }

  // Everything downstream (route handlers, services, audit, notifications) is scoped to this org.
  // Identity routes (the user's own profile, sessions, passkeys, notifications) always run in the home org,
  // because the user row lives there.
  const path = req.originalUrl.split("?")[0];
  const homeScoped =
    path.startsWith("/api/v1/auth") ||
    path.startsWith("/api/v1/notifications") ||
    path.startsWith("/api/v1/org/switch");
  if (homeScoped) req.user.orgId = session.user.orgId;
  tenantStore.run({ orgId: req.user.orgId }, () => next());
});

/** Sensitive actions (credentials, 2FA, approvals) are never allowed from an impersonated session. */
export const blockWhileImpersonating: RequestHandler = (req, _res, next) => {
  if (req.user?.impersonatedById) {
    return next(
      new HttpError(403, "Not allowed while impersonating another user", "impersonation_blocked"),
    );
  }
  next();
};
