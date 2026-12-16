import type { RequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { HttpError } from "./errors";
import { isTenantOrigin } from "../lib/org-url";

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
  // Machine-to-machine: authenticated by X-Provider-Key / provider signature, never by cookies.
  if (req.path.startsWith("/api/v1/webhooks/")) return next();
  // Provider key calls carry no cookies; session-based provider calls still go through CSRF below.
  if (req.path.startsWith("/api/v1/provider/") && req.headers["x-provider-key"] !== undefined)
    return next();
  // Public, cookie-less forms (rate limited, honeypot + email verification).
  if (req.path.startsWith("/api/v1/access-requests") && !req.cookies?.[env.SESSION_COOKIE_NAME])
    return next();
  if (env.NODE_ENV === "test") return next();

  // Layer 1: Origin / Referer must strictly match WEB_ORIGIN
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) {
    return next(new HttpError(403, "CSRF validation failed: missing origin", "csrf_failed"));
  }

  try {
    const requestOrigin = new URL(origin).origin;
    const expectedOrigin = new URL(env.WEB_ORIGIN).origin;

    if (requestOrigin !== expectedOrigin && !isTenantOrigin(requestOrigin)) {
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
