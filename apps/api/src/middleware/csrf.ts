import type { RequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { HttpError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Endpoints that cannot possibly carry a CSRF cookie yet (pre-auth):
 *   - /login: the cookie is minted by the response to this call
 *   - /invite/accept: same - user has no session until success
 * These are protected by rate limit + credentials instead.
 */
const PRE_AUTH_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/invite/accept",
  "/api/v1/auth/2fa/authenticate",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password",
  "/api/v1/auth/passkeys/login/options",
  "/api/v1/auth/passkeys/login/verify",
]);

function tokensEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (PRE_AUTH_PATHS.has(req.path)) return next();
  if (env.NODE_ENV === "test") return next();

  // Layer 1: Origin / Referer must strictly match WEB_ORIGIN
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) {
    return next(new HttpError(403, "CSRF validation failed: missing origin", "csrf_failed"));
  }

  try {
    const requestOrigin = new URL(origin).origin;
    const expectedOrigin = new URL(env.WEB_ORIGIN).origin;

    if (requestOrigin !== expectedOrigin) {
      return next(new HttpError(403, "CSRF validation failed: invalid origin", "csrf_failed"));
    }
  } catch {
    return next(new HttpError(403, "CSRF validation failed: malformed origin", "csrf_failed"));
  }

  // Layer 2: double-submit token. Required for every authenticated (session-cookie) mutation:
  // a session without a matching csrf cookie + header is rejected (fail closed).
  const cookieToken = req.cookies?.["csrf"];
  const hasSession = typeof req.cookies?.[env.SESSION_COOKIE_NAME] === "string";
  if (hasSession || typeof cookieToken === "string") {
    const headerToken = req.headers["x-csrf-token"];
    if (
      typeof cookieToken !== "string" ||
      typeof headerToken !== "string" ||
      !tokensEqual(cookieToken, headerToken)
    ) {
      return next(new HttpError(403, "CSRF validation failed: token mismatch", "csrf_failed"));
    }
  }

  next();
};
