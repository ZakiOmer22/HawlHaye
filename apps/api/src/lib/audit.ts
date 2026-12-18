import { createHmac } from "node:crypto";
import type { Request } from "express";
import type { Prisma } from "../generated/prisma/client";
import { prisma } from "./prisma";
import { currentOrgId } from "./tenant";
import { env } from "../config/env";

type AuditInput = {
  actorId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  meta?: Prisma.InputJsonValue;
  req?: Request;
};

const GENESIS = "0".repeat(64);
/** Arbitrary but stable advisory-lock key. Protects the chain from forking. */
const CHAIN_LOCK_KEY = 984_221_556;

/** Deterministic JSON: sorted keys, no whitespace. */
function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return (
    "{" +
    keys
      .map((k) => JSON.stringify(k) + ":" + canonicalize((value as Record<string, unknown>)[k]))
      .join(",") +
    "}"
  );
}

function hmac(input: string): string {
  return createHmac("sha256", env.AUDIT_CHAIN_SECRET).update(input).digest("hex");
}

/**
 * What Postgres will hand back for a JSON column: `undefined` keys dropped, Dates as ISO strings, etc.
 * Hashing this form (on write AND on verify) keeps both sides identical.
 */
function normalizeMeta(meta: unknown): unknown {
  return JSON.parse(JSON.stringify(meta ?? {}));
}

function canonicalRecord(fields: {
  actorId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  meta: unknown;
  ip: string | null;
  userAgent: string | null;
}): string {
  return canonicalize({
    actorId: fields.actorId,
    action: fields.action,
    entityType: fields.entityType,
    entityId: fields.entityId,
    meta: normalizeMeta(fields.meta),
    ip: fields.ip,
    userAgent: fields.userAgent,
  });
}

export const REANCHOR_ACTION = "audit.chain_reanchored";

export async function writeAudit(input: AuditInput) {
  const { req, meta: rawMeta, ...rest } = input;
  const ip = req?.ip ?? null;
  const userAgent = req?.get("user-agent") ?? null;

  // While an administrator impersonates someone, record the real actor in the entry itself.
  const impersonatedBy = req?.user?.impersonatedById;
  // Likewise while a parent-org administrator is switched into a sub-organisation.
  const switchedFrom =
    req?.user && req.user.homeOrgId !== req.user.orgId ? req.user.homeOrgId : undefined;
  const meta = (
    impersonatedBy || switchedFrom
      ? {
          ...((rawMeta as Record<string, unknown> | undefined) ?? {}),
          ...(impersonatedBy ? { impersonatedBy } : {}),
          ...(switchedFrom ? { switchedFromOrg: switchedFrom } : {}),
        }
      : rawMeta
  ) as Prisma.InputJsonValue | undefined;

  const orgId: string | null = req?.user?.orgId ?? currentOrgId() ?? null;

  return prisma.$transaction(async (tx) => {
    // Serialise writes so the chain cannot fork under concurrency.
    // One chain per organisation (null = platform / pre-auth events).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CHAIN_LOCK_KEY}, hashtext(${orgId ?? "__platform__"}))`;

    const last = await tx.auditLog.findFirst({
      where: { orgId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { hash: true, createdAt: true },
    });
    const prevHash = last?.hash || GENESIS;

    // Postgres now() is the transaction START time, which can predate a row committed by a
    // transaction that took the lock first. Stamp the time after the lock, strictly increasing.
    const nowMs = Date.now();
    const createdAt = new Date(Math.max(nowMs, (last?.createdAt.getTime() ?? 0) + 1));

    const canonical = canonicalRecord({
      actorId: rest.actorId ?? null,
      action: rest.action,
      entityType: rest.entityType ?? null,
      entityId: rest.entityId ?? null,
      meta,
      ip,
      userAgent,
    });
    const hash = hmac(prevHash + canonical);

    return tx.auditLog.create({
      data: {
        ...rest,
        orgId,
        ip,
        userAgent,
        meta: normalizeMeta(meta) as Prisma.InputJsonValue,
        prevHash,
        hash,
        createdAt,
      },
    });
  });
}

export type AuditVerifyResult = {
  ok: boolean;
  checked: number;
  brokenAt?: string;
  reason?: "fork" | "link" | "content";
  /** Rows older than the latest re-anchor checkpoint: links verified, content not re-checked. */
  contentUnverified?: number;
};

const VERIFY_BATCH = 500;

/**
 * Two passes:
 *  1. Link integrity over the WHOLE chain, following prevHash -> hash links (independent of any
 *     timestamp ordering). Detects deleted, inserted, reordered or forked rows.
 *  2. Content integrity (HMAC over the row) from the latest re-anchor checkpoint onward, in
 *     batches. Rows older than a checkpoint were already unverifiable when it was written
 *     (written by an older, buggy canonicalisation); their links are still enforced.
 * Rows with an empty hash predate the chain and are ignored.
 */
export async function verifyAuditChain(
  fromDate?: Date,
  chainOrgId: string | null = currentOrgId() ?? null,
): Promise<AuditVerifyResult> {
  const slim = await prisma.auditLog.findMany({
    where: { hash: { not: "" }, orgId: chainOrgId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, createdAt: true, hash: true, prevHash: true, action: true },
  });

  const byPrev = new Map<string, (typeof slim)[number]>();
  for (const row of slim) {
    const prev = row.prevHash ?? GENESIS;
    if (byPrev.has(prev))
      return { ok: false, checked: slim.length, brokenAt: row.id, reason: "fork" };
    byPrev.set(prev, row);
  }

  const ordered: typeof slim = [];
  let cursor = byPrev.get(GENESIS);
  while (cursor) {
    ordered.push(cursor);
    cursor = byPrev.get(cursor.hash);
  }
  if (ordered.length !== slim.length) {
    const seen = new Set(ordered.map((r) => r.id));
    const first = slim.find((r) => !seen.has(r.id));
    return { ok: false, checked: slim.length, brokenAt: first?.id, reason: "link" };
  }

  let startIdx = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i].action === REANCHOR_ACTION) {
      startIdx = i;
      break;
    }
  }

  for (let i = startIdx; i < ordered.length; i += VERIFY_BATCH) {
    const batch = ordered.slice(i, i + VERIFY_BATCH);
    const full = await prisma.auditLog.findMany({
      where: { id: { in: batch.map((r) => r.id) }, orgId: chainOrgId },
      select: {
        id: true,
        actorId: true,
        action: true,
        entityType: true,
        entityId: true,
        meta: true,
        ip: true,
        userAgent: true,
        prevHash: true,
        hash: true,
        createdAt: true,
      },
    });
    const byId = new Map(full.map((r) => [r.id, r]));
    for (const slimRow of batch) {
      const row = byId.get(slimRow.id);
      if (!row) return { ok: false, checked: slim.length, brokenAt: slimRow.id, reason: "link" };
      if (fromDate && row.createdAt < fromDate) continue;
      const canonical = canonicalRecord(row);
      if (row.hash !== hmac((row.prevHash ?? GENESIS) + canonical)) {
        return { ok: false, checked: slim.length, brokenAt: row.id, reason: "content" };
      }
    }
  }

  return { ok: true, checked: slim.length, contentUnverified: startIdx };
}

/** Writes a signed checkpoint: content verification restarts here; links are still enforced. */
export async function reanchorAuditChain(actorId: string, note: string, req?: Request) {
  return writeAudit({
    actorId,
    action: REANCHOR_ACTION,
    entityType: "AuditLog",
    meta: { note: note.slice(0, 500) },
    req,
  });
}
