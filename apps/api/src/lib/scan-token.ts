import crypto from "node:crypto";
import type { Request } from "express";

/**
 * The built-in security scan calls this API over loopback. Its requests carry a random token that
 * exists only in this process's memory, so they are not counted against the per-IP rate limits.
 * Without this, a scan run from the same machine as the administrator could use up the login
 * budget (15 attempts / 15 min) and lock the person who started it out for 15 minutes.
 *
 * The token never leaves the process and changes on every restart, so an outside client cannot
 * use it to skip the limits (it must also come from a loopback address).
 */
export const SCAN_HEADER = "x-hawl-scan";
const TOKEN = crypto.randomBytes(24).toString("hex");

export const scanHeaders = (): Record<string, string> => ({ [SCAN_HEADER]: TOKEN });

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function isScanRequest(req: Request): boolean {
  const got = req.headers[SCAN_HEADER];
  if (typeof got !== "string" || got.length !== TOKEN.length) return false;
  if (!LOOPBACK.has(req.socket.remoteAddress ?? "")) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(TOKEN));
}
