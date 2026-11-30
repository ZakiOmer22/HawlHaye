import { makeLimiter } from "../lib/rate-limit";

// Global API limiter: 5000 requests / 15 min is safe for real-time polling apps.
export const globalLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5000,
  message: "You have made too many requests. Please wait a few minutes and try again.",
});

// Brute-force protection for unauthenticated auth endpoints.
export const authLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: "Too many authentication attempts. Please try again in 15 minutes.",
});

// Heavy / spam-prone actions (e.g. contact form).
export const strictLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: "You have exceeded the limit for this action. Please try again later.",
});

// Re-entering the account password for a sensitive action (2FA, passkeys): counted per user.
export const passwordConfirmLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  perUser: true,
  message: "Too many attempts. Please try again in 15 minutes.",
});

// Ticket / reply creation with optional image upload: counted per user.
export const ticketLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  max: 30,
  perUser: true,
  message: "You are creating tickets too quickly. Please try again later.",
});

// Unauthenticated passkey endpoints.
export const passkeyLoginLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many sign-in attempts. Please try again in 15 minutes.",
});
