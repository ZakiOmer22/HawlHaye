import rateLimit, { type Options } from "express-rate-limit";
import type { Request } from "express";
import { HttpError } from "../middleware/errors";
import { isScanRequest } from "./scan-token";

type LimiterOptions = {
  windowMs: number;
  max: number;
  message: string;
  /** Count per authenticated user instead of per IP. */
  perUser?: boolean;
  /** Count per value of a string field in the JSON body (e.g. "email"), falling back to IP. */
  keyFromBody?: string;
};

/**
 * Shared rate limiter factory.
 *
 * All 429 responses use the central error handler:
 * { error: "too_many_requests", message }
 */
export function makeLimiter(opts: LimiterOptions) {
  const config: Partial<Options> = {
    // The built-in security scan (loopback + in-memory token) never uses up anyone's budget.
    skip: isScanRequest,
    windowMs: opts.windowMs,
    limit: opts.max,
    standardHeaders: true,
    legacyHeaders: false,

    handler: (_req, _res, next) => {
      next(new HttpError(429, opts.message, "too_many_requests"));
    },
  };

  if (opts.perUser) {
    config.keyGenerator = (req: Request) => {
      if (req.user?.id) {
        return `user:${req.user.id}`;
      }

      return req.ip ?? "unknown";
    };
  }

  if (opts.keyFromBody) {
    const field = opts.keyFromBody;
    config.keyGenerator = (req: Request) => {
      const v = (req.body as Record<string, unknown> | undefined)?.[field];
      return typeof v === "string" && v.length > 0 && v.length <= 254
        ? `${field}:${v.trim().toLowerCase()}`
        : (req.ip ?? "unknown");
    };
  }
  return rateLimit(config);
}
