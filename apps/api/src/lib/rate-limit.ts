import rateLimit, { type Options } from "express-rate-limit";
import type { Request } from "express";
import { HttpError } from "../middleware/errors";

type LimiterOptions = {
  windowMs: number;
  max: number;
  message: string;
  /** Count per authenticated user instead of per IP. */
  perUser?: boolean;
};

/**
 * Shared rate limiter factory.
 *
 * All 429 responses use the central error handler:
 * { error: "too_many_requests", message }
 */
export function makeLimiter(opts: LimiterOptions) {
  const config: Partial<Options> = {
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

  return rateLimit(config);
}
