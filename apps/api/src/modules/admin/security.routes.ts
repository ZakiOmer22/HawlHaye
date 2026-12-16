import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/async";
import { HttpError } from "../../middleware/errors";
import { makeLimiter } from "../../lib/rate-limit";
import { writeAudit } from "../../lib/audit";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import {
  BackupError,
  createBackup,
  listBackups,
  resolveBackupFile,
  verifyBackup,
} from "../../lib/backup";
import { AREA_IDS, SCAN_AREAS, runSelfScan } from "../../lib/security-scan";
import {
  buildSecurityReportDocx,
  reportStyleSchema,
  safeStyle,
  SAMPLE_LOG,
  SAMPLE_RESULTS,
  type ReportMeta,
  type ScanResult,
} from "../../lib/security-report";

export const securityRouter = Router();

securityRouter.use(requireAuth);
securityRouter.use((req, _res, next) => {
  if (!req.user?.isProvider) {
    return next(new HttpError(403, "Only the vendor organisation can use this.", "forbidden"));
  }
  next();
});

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_RUNS = 50;
const MAX_TEMPLATES = 30;
const areaLabels: Record<string, string> = Object.fromEntries(
  SCAN_AREAS.map((a) => [a.id, a.label]),
);

/** Logs of runs that are still in progress. Finished runs live in the database. */
const live = new Map<string, string[]>();

/** Plain JSON copy so Prisma accepts it as a Json column value. */
const json = (v: unknown) => JSON.parse(JSON.stringify(v));

const startLimiter = makeLimiter({
  windowMs: 60 * 60_000,
  max: 10,
  message: "Too many security checks started. Try again later.",
  perUser: true,
});

const startSchema = z.object({
  areas: z.array(z.enum(AREA_IDS as [string, ...string[]])).min(1),
  title: z.string().trim().max(120).default("Security Check-up Report"),
  organization: z.string().trim().max(120).default("HAWLHAYE"),
  preparedBy: z.string().trim().max(120).default(""),
  notes: z.string().max(4000).default(""),
  /** Either a saved template or a one-off style; neither means the default gold-and-blue look. */
  templateId: z.string().max(40).optional(),
  style: reportStyleSchema.optional(),
});

const templateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  style: reportStyleSchema,
});

type RunRow = {
  id: string;
  status: string;
  title: string;
  startedAt: Date;
  finishedAt: Date | null;
  results: unknown;
  meta: unknown;
};

const resultsOf = (r: RunRow): ScanResult[] =>
  Array.isArray(r.results) ? (r.results as ScanResult[]) : [];

function summary(r: RunRow) {
  const results = resultsOf(r);
  const c = (s: string) => results.filter((x) => x.status === s).length;
  const meta = r.meta as Partial<ReportMeta>;
  return {
    id: r.id,
    // A row left "running" by a restart can no longer finish.
    status: r.status === "running" && !live.has(r.id) ? "failed" : r.status,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    title: r.title,
    areas: meta.areas ?? [],
    counts: { pass: c("PASS"), fail: c("FAIL"), warn: c("WARN"), info: c("INFO") },
  };
}

securityRouter.get("/areas", (_req, res) => {
  res.json({ data: SCAN_AREAS });
});

/* ───────── report templates (shared by all system admins) ───────── */

securityRouter.get(
  "/templates",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.reportTemplate.findMany({
      orderBy: { name: "asc" },
      take: MAX_TEMPLATES,
    });
    res.json({
      data: rows.map((t) => ({
        id: t.id,
        name: t.name,
        style: safeStyle(t.style),
        updatedAt: t.updatedAt,
      })),
    });
  }),
);

securityRouter.post(
  "/templates",
  asyncHandler(async (req, res) => {
    const input = templateSchema.parse(req.body);
    if ((await prisma.reportTemplate.count()) >= MAX_TEMPLATES) {
      throw new HttpError(409, `You can keep at most ${MAX_TEMPLATES} templates.`, "conflict");
    }
    try {
      const t = await prisma.reportTemplate.create({
        data: { name: input.name, style: json(input.style), createdById: req.user!.id },
      });
      await writeAudit({
        actorId: req.user!.id,
        action: "security.template_created",
        entityType: "ReportTemplate",
        entityId: t.id,
        req,
      });
      res
        .status(201)
        .json({ data: { id: t.id, name: t.name, style: input.style, updatedAt: t.updatedAt } });
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") {
        throw new HttpError(409, "A template with that name already exists.", "conflict");
      }
      throw err;
    }
  }),
);

securityRouter.put(
  "/templates/:id",
  asyncHandler(async (req, res) => {
    const input = templateSchema.parse(req.body);
    const id = String(req.params.id);
    const existing = await prisma.reportTemplate.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Template not found.", "not_found");
    try {
      const t = await prisma.reportTemplate.update({
        where: { id },
        data: { name: input.name, style: json(input.style) },
      });
      await writeAudit({
        actorId: req.user!.id,
        action: "security.template_updated",
        entityType: "ReportTemplate",
        entityId: id,
        req,
      });
      res.json({ data: { id: t.id, name: t.name, style: input.style, updatedAt: t.updatedAt } });
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") {
        throw new HttpError(409, "A template with that name already exists.", "conflict");
      }
      throw err;
    }
  }),
);

securityRouter.delete(
  "/templates/:id",
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const r = await prisma.reportTemplate.deleteMany({ where: { id } });
    if (r.count === 0) throw new HttpError(404, "Template not found.", "not_found");
    await writeAudit({
      actorId: req.user!.id,
      action: "security.template_deleted",
      entityType: "ReportTemplate",
      entityId: id,
      req,
    });
    res.status(204).end();
  }),
);

/** Build a sample report in the given style, so the look can be checked before running anything. */
securityRouter.post("/templates/preview", (req, res) => {
  const style = reportStyleSchema.parse(req.body?.style ?? {});
  const meta: ReportMeta = {
    title: "Sample security report",
    organization: "HAWLHAYE",
    preparedBy: "Preview",
    notes: "This is a preview with sample data.",
    areas: ["headers", "authz", "cors", "caching"],
    target: "Preview only",
    startedAt: new Date().toISOString(),
  };
  const buf = buildSecurityReportDocx(meta, SAMPLE_RESULTS, SAMPLE_LOG, areaLabels, style);
  res.setHeader("Content-Type", DOCX);
  res.setHeader("Content-Disposition", 'attachment; filename="report-style-preview.docx"');
  res.send(buf);
});

/* ───────── scans ───────── */

securityRouter.post(
  "/scans",
  startLimiter,
  asyncHandler(async (req, res) => {
    if (live.size > 0) {
      throw new HttpError(409, "A security check is already running.", "conflict");
    }
    const input = startSchema.parse(req.body);
    let style = input.style ?? safeStyle({});
    if (input.templateId) {
      const t = await prisma.reportTemplate.findUnique({ where: { id: input.templateId } });
      if (!t) throw new HttpError(404, "Template not found.", "not_found");
      style = safeStyle(t.style);
    }
    const meta: ReportMeta = {
      title: input.title,
      organization: input.organization,
      preparedBy: input.preparedBy,
      notes: input.notes,
      areas: input.areas,
      target: `API (this server) and ${env.WEB_ORIGIN}`,
      startedAt: new Date().toISOString(),
    };
    const row = await prisma.securityScanRun.create({
      data: {
        status: "running",
        title: input.title,
        startedById: req.user!.id,
        meta: json(meta),
        style: json(style),
        log: [],
        results: [],
      },
    });
    const id = row.id;
    const log: string[] = [];
    live.set(id, log);

    // Keep the newest MAX_RUNS runs.
    void prisma.securityScanRun
      .findMany({ orderBy: { startedAt: "desc" }, skip: MAX_RUNS, select: { id: true } })
      .then((old) =>
        old.length
          ? prisma.securityScanRun.deleteMany({ where: { id: { in: old.map((o) => o.id) } } })
          : null,
      )
      .catch(() => undefined);

    await writeAudit({
      actorId: req.user!.id,
      action: "security.scan_started",
      entityType: "SecurityScan",
      entityId: id,
      meta: { areas: input.areas },
      req,
    });

    void runSelfScan(new Set(input.areas), (line) => log.push(line))
      .then((results) => ({ status: "done", results }))
      .catch((err: unknown) => {
        log.push(`Scan failed: ${(err as Error).message}`);
        return { status: "failed", results: [] as ScanResult[] };
      })
      .then(async ({ status, results }) => {
        await prisma.securityScanRun.update({
          where: { id },
          data: { status, finishedAt: new Date(), log: json(log), results: json(results) },
        });
        live.delete(id);
        const c = (s: string) => results.filter((x) => x.status === s).length;
        await writeAudit({
          actorId: req.user!.id,
          action: "security.scan_finished",
          entityType: "SecurityScan",
          entityId: id,
          meta: { status, pass: c("PASS"), fail: c("FAIL"), warn: c("WARN") },
        });
      })
      .catch(() => {
        live.delete(id);
      });

    res.status(202).json({ data: { id } });
  }),
);

securityRouter.get(
  "/scans",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.securityScanRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 30,
    });
    res.json({ data: rows.map(summary) });
  }),
);

securityRouter.get(
  "/scans/:id",
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const row = await prisma.securityScanRun.findUnique({ where: { id } });
    if (!row) throw new HttpError(404, "Scan not found.", "not_found");
    const log = live.get(id) ?? (Array.isArray(row.log) ? (row.log as string[]) : []);
    res.json({
      data: {
        ...summary(row),
        log,
        results: resultsOf(row),
        meta: row.meta,
        style: safeStyle(row.style),
      },
    });
  }),
);

/** Optional ?templateId= re-skins an old run with a different template. */
securityRouter.get(
  "/scans/:id/report.docx",
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const row = await prisma.securityScanRun.findUnique({ where: { id } });
    if (!row) throw new HttpError(404, "Scan not found.", "not_found");
    if (row.status === "running")
      throw new HttpError(409, "The scan is still running.", "conflict");
    let style = safeStyle(row.style);
    const templateId = typeof req.query.templateId === "string" ? req.query.templateId : "";
    if (templateId) {
      const t = await prisma.reportTemplate.findUnique({ where: { id: templateId } });
      if (!t) throw new HttpError(404, "Template not found.", "not_found");
      style = safeStyle(t.style);
    }
    const buf = buildSecurityReportDocx(
      row.meta as ReportMeta,
      resultsOf(row),
      Array.isArray(row.log) ? (row.log as string[]) : [],
      areaLabels,
      style,
    );
    res.setHeader("Content-Type", DOCX);
    res.setHeader("Content-Disposition", 'attachment; filename="HAWLHAYE-security-report.docx"');
    res.send(buf);
  }),
);

/* ───────── backups ───────── */

const toHttp = (err: unknown): never => {
  if (err instanceof BackupError) throw new HttpError(err.status, err.message, "backup");
  throw err;
};

const backupLimiter = makeLimiter({
  windowMs: 60 * 60_000,
  max: 6,
  message: "Too many backups started. Try again later.",
  perUser: true,
});

securityRouter.get(
  "/backups",
  asyncHandler(async (_req, res) => {
    res.json({ data: listBackups() });
  }),
);

/** Make a backup right now (also happens automatically every night). */
securityRouter.post(
  "/backups",
  backupLimiter,
  asyncHandler(async (req, res) => {
    try {
      const files = await createBackup("manual");
      await writeAudit({
        actorId: req.user!.id,
        action: "backup.created",
        entityType: "Backup",
        entityId: files[0]?.name ?? "backup",
        req,
      });
      res.status(201).json({ data: listBackups() });
    } catch (err) {
      toHttp(err);
    }
  }),
);

const fileRef = z.object({ day: z.string().max(8), name: z.string().max(200) });

/** Check that a backup file is complete and readable. Never changes data. */
securityRouter.post(
  "/backups/verify",
  asyncHandler(async (req, res) => {
    const { day, name } = fileRef.parse(req.body);
    try {
      res.json({ data: await verifyBackup(day, name) });
    } catch (err) {
      toHttp(err);
    }
  }),
);

/** Download one backup file. Logged, because a backup contains all the data. */
securityRouter.get(
  "/backups/:day/:name/download",
  asyncHandler(async (req, res) => {
    const { day, name } = fileRef.parse({ day: req.params.day, name: req.params.name });
    let file: string;
    try {
      file = resolveBackupFile(day, name);
    } catch (err) {
      return toHttp(err);
    }
    await writeAudit({
      actorId: req.user!.id,
      action: "backup.downloaded",
      entityType: "Backup",
      entityId: name,
      req,
    });
    res.download(file, name);
  }),
);
