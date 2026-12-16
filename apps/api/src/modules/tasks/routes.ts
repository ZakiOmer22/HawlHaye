import { Router, type Request } from "express";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client";
import multer from "multer";
import path from "path";
import crypto from "crypto";
import fs from "fs";
import { makeLimiter } from "../../lib/rate-limit";
import { safeFromBuffer } from "../../lib/safe-file-type";
import {
  createTaskSchema,
  assignTaskSchema,
  transitionSchema,
  TASK_CREATOR_ROLES,
} from "@hawl/shared";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/async";
import { requireAuth } from "../../middleware/auth";
import { requireRole } from "../../middleware/rbac";
import { HttpError } from "../../middleware/errors";
import { logSecurityEvent } from "../../lib/security";
import { writeAudit } from "../../lib/audit";
import { logger } from "../../lib/logger";
import { emitNotification, notificationBus } from "../../lib/events";
import {
  canAccessTask,
  createTask,
  assignTask,
  transitionTask,
  delegateTask,
  respondToDelegation,
  softDeleteTask,
  taskScopeFor,
} from "./service";
import { signAttachmentToken, verifyAttachmentToken } from "../../lib/signedUrl";
import { env } from "../../config/env";
import { assertStorageAvailable } from "../../middleware/upload"; // ADDED IMPORT
import xss from "xss";
import { requireOrgId } from "../../lib/tenant";

// Attachment fields that are safe to return. `storageKey` (the on-disk file name) is deliberately
// left out: clients download through the authenticated /download or signed /view endpoints by id.
const ATTACHMENT_SELECT = {
  id: true,
  taskId: true,
  uploadedById: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
} as const;

function pathParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) throw new HttpError(400, `Missing ${name}`, "invalid_request");
  return value;
}

// ── Types for Access Control ──────────────────────────────────
type AuthUser = {
  id: string;
  role: string;
  officeId?: string | null;
};

type TaskWithDelegations = Prisma.TaskGetPayload<{
  include: { delegations: true };
}>;

// ── Centralized access check ───────────────────────────────────
// Single source of truth is taskScopeFor() in ./service (Dean/Deputy: all; coordinators: own reporting
// line; administrators: own + their coordinators' tasks; technicians: own). Delegations are included.
async function canViewTask(user: AuthUser, task: TaskWithDelegations): Promise<boolean> {
  if (!task) return false;
  return canAccessTask(user as unknown as Parameters<typeof canAccessTask>[0], task);
}
// ────────────────────────────────────────────────────────────────

// ── File Upload Configuration ──────────────────────────────────
const UPLOAD_DIR = path.join(process.cwd(), "uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const uploadLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  max: 30,
  perUser: true,
  message: "Upload limit reached. Try again later.",
});

const transitionLimiter = makeLimiter({
  windowMs: 60_000,
  max: 30,
  perUser: true,
  message: "Slow down.",
});

export const tasksRouter = Router();

const TASK_STATUSES = [
  "UNASSIGNED",
  "ASSIGNED",
  "IN_PROGRESS",
  "BLOCKED",
  "REVIEW",
  "COMPLETED",
] as const;

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}
tasksRouter.use(requireAuth);

tasksRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const where: Prisma.TaskWhereInput = { deletedAt: null };
    if (req.query.mine === "true") {
      where.OR = [
        { ownerId: req.user!.id },
        { delegations: { some: { delegateId: req.user!.id, status: "ACCEPTED" } } },
      ];
    }
    if (typeof req.query.status === "string") {
      const status = TASK_STATUSES.find((st) => st === req.query.status);
      if (!status) throw new HttpError(400, "Invalid status filter", "invalid_request");
      where.status = status;
    }

    // FIXED: Only Admin, Dean, or Deputy can override the office scope
    if (typeof req.query.officeId === "string") {
      const isLeadership = ["ADMINISTRATOR", "DEAN", "DEPUTY"].includes(req.user!.role);
      if (isLeadership) {
        where.officeId = req.query.officeId;
      }
    }

    if (typeof req.query.categoryId === "string") where.categoryId = req.query.categoryId;
    if (typeof req.query.ownerId === "string") where.ownerId = req.query.ownerId;
    if (req.query.overdue === "true") {
      where.dueDate = { lt: new Date() };
      where.status = { not: "COMPLETED" };
    }
    if (typeof req.query.q === "string" && req.query.q.trim()) {
      const q = req.query.q.trim().slice(0, 200);
      where.AND = [
        {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
          ],
        },
      ];
    }

    const take = clampInt(req.query.take, 100, 1, 200);
    const skip = clampInt(req.query.skip, 0, 0, 100_000);
    // Scope is AND-ed in last so no filter above can widen what the caller is allowed to see.
    const scoped: Prisma.TaskWhereInput = { AND: [taskScopeFor(req.user!), where] };
    const [data, total] = await Promise.all([
      prisma.task.findMany({
        where: scoped,
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
        take,
        skip,
        include: {
          owner: { select: { id: true, fullName: true } },
          category: { select: { id: true, name: true, color: true } },
          office: { select: { id: true, name: true } },
        },
      }),
      prisma.task.count({ where: scoped }),
    ]);
    res.json({ data, meta: { total, take, skip } });
  }),
);

tasksRouter.get(
  "/board",
  asyncHandler(async (req, res) => {
    const where: Prisma.TaskWhereInput = { deletedAt: null };

    // FIX: If Technician, they only see what's assigned to them or delegated to them
    if (req.user!.role === "LAB_TECHNICIAN") {
      where.OR = [
        { ownerId: req.user!.id },
        { delegations: { some: { delegateId: req.user!.id, status: "ACCEPTED" } } },
      ];
    }

    // Bounded: the board shows open work plus recently completed tasks, never the whole history.
    const recentCompletion = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const tasks = await prisma.task.findMany({
      where: {
        AND: [
          taskScopeFor(req.user!),
          where,
          { OR: [{ status: { not: "COMPLETED" } }, { updatedAt: { gte: recentCompletion } }] },
        ],
      },
      take: 1000,
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }],
      include: {
        owner: { select: { id: true, fullName: true } },
        category: { select: { id: true, name: true, color: true } },
      },
    });
    const columns: Record<string, typeof tasks> = {
      UNASSIGNED: [],
      ASSIGNED: [],
      IN_PROGRESS: [],
      BLOCKED: [],
      REVIEW: [],
      COMPLETED: [],
    };
    for (const t of tasks) {
      const bucket = columns[t.status];
      if (bucket) bucket.push(t);
    }
    res.json({ data: columns });
  }),
);

tasksRouter.post(
  "/",
  requireRole(...TASK_CREATOR_ROLES),
  asyncHandler(async (req, res) => {
    const input = createTaskSchema.parse(req.body);
    const task = await createTask(req.user!, input);

    if (task.ownerId) {
      emitNotification(task.ownerId, {
        type: "info",
        title: "New Task Assigned",
        message: `You have been assigned to ${task.title}`,
        link: `/tasks/${task.id}`,
      });
    }

    res.status(201).json({ data: task });
  }),
);

tasksRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findUnique({
      where: { id: pathParam(req, "id") },
      include: {
        // No email here: every role that can view a task (including technicians) would receive
        // the owner's address. Nothing in the web or mobile app reads it.
        owner: { select: { id: true, fullName: true } },
        createdBy: { select: { id: true, fullName: true } },
        assignedBy: { select: { id: true, fullName: true } },
        category: true,
        office: true,
        delegations: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    // FIX: Use canViewTask
    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: task.id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }
    res.json({ data: task });
  }),
);

const updateTaskSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    categoryId: z.string().min(1).optional(),
    officeId: z.string().min(1).optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
    dueDate: z.coerce.date().nullable().optional(),
  })
  .strict();

tasksRouter.patch(
  "/:id",
  // Editing task details (deadline, priority, office...) is a leadership action; owners and
  // delegates move tasks through the workflow instead of rewriting their own deadlines.
  requireRole("DEAN", "DEPUTY"),
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const input = updateTaskSchema.parse(req.body);
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(input) as (keyof typeof input)[]) {
      const before = task[key as keyof typeof task];
      const after = input[key];
      if (JSON.stringify(before) !== JSON.stringify(after))
        changes[key] = { from: before, to: after };
    }

    const updated = await prisma.task.update({ where: { id }, data: input });
    await prisma.taskEvent.create({
      data: {
        orgId: requireOrgId(),
        taskId: id,
        actorId: req.user!.id,
        type: "STATUS_CHANGED",
        note: `Details updated: ${Object.keys(changes).join(", ") || "no change"}`,
      },
    });
    await writeAudit({
      actorId: req.user!.id,
      action: "task.updated",
      entityType: "Task",
      entityId: id,
      meta: { changes: JSON.parse(JSON.stringify(changes)) },
      req,
    });

    notificationBus.emit("board-changed");

    res.json({ data: updated });
  }),
);

tasksRouter.post(
  "/:id/assign",
  requireRole("DEAN", "DEPUTY", "FACULTY_COORDINATOR", "LABS_COORDINATOR"),
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const input = assignTaskSchema.parse(req.body);
    const updated = await assignTask(req.user!, id, input);

    res.json({ data: updated });
  }),
);

tasksRouter.post(
  "/:id/transition",
  transitionLimiter,
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const input = transitionSchema.parse(req.body);
    if (input.to === "COMPLETED" && req.user!.impersonatedById) {
      throw new HttpError(
        403,
        "Not allowed while impersonating another user",
        "impersonation_blocked",
      );
    }
    const updated = await transitionTask(req.user!, id, input);

    if (updated.status === "REVIEW") {
      const deans = await prisma.user.findMany({
        where: { role: { in: ["DEAN", "DEPUTY"] }, active: true },
        select: { id: true },
      });

      deans.forEach((dean) => {
        emitNotification(dean.id, {
          type: "warning",
          title: "Task Awaiting Review",
          message: `${updated.title} has been submitted for approval.`,
          link: `/review`,
        });
      });
    }

    res.json({ data: updated });
  }),
);

const delegateSchema = z
  .object({
    delegateId: z.string().min(1),
    reason: z.string().trim().min(3).max(1000).optional(),
  })
  .strict();

tasksRouter.post(
  "/:id/delegate",
  asyncHandler(async (req, res) => {
    const input = delegateSchema.parse(req.body);
    const d = await delegateTask(req.user!, pathParam(req, "id"), input);

    res.status(201).json({ data: d });
  }),
);

const respondSchema = z.object({ action: z.enum(["ACCEPTED", "DECLINED"]) }).strict();

tasksRouter.post(
  "/:id/delegation/:delegationId/respond",
  asyncHandler(async (req, res) => {
    const input = respondSchema.parse(req.body);
    const d = await respondToDelegation(
      req.user!,
      pathParam(req, "id"),
      pathParam(req, "delegationId"),
      input.action,
    );
    notificationBus.emit("board-changed");
    res.json({ data: d });
  }),
);

tasksRouter.get(
  "/:id/events",
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const data = await prisma.taskEvent.findMany({
      where: { taskId: id },
      orderBy: { createdAt: "asc" },
      include: { actor: { select: { id: true, fullName: true } } },
    });
    res.json({ data });
  }),
);

const commentSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .transform((val) => xss(val)),
  })
  .strict();

tasksRouter.post(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const input = commentSchema.parse(req.body);
    const comment = await prisma.$transaction(async (tx) => {
      const c = await tx.comment.create({
        data: { orgId: requireOrgId(), taskId: id, authorId: req.user!.id, body: input.body },
      });
      await tx.taskEvent.create({
        data: { orgId: requireOrgId(), taskId: id, actorId: req.user!.id, type: "COMMENTED" },
      });
      return c;
    });
    res.status(201).json({ data: comment });
  }),
);

tasksRouter.get(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const data = await prisma.comment.findMany({
      where: { taskId: id, deletedAt: null },
      orderBy: { createdAt: "asc" },
      include: { author: { select: { id: true, fullName: true } } },
    });
    res.json({ data });
  }),
);

// ── ATTACHMENTS ────────────────────────────────────────────────

tasksRouter.post(
  "/:id/attachments",
  uploadLimiter,
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    if (!req.file) throw new HttpError(400, "No file uploaded", "invalid_request");

    const fileBuffer = req.file.buffer;
    const type = await safeFromBuffer(fileBuffer);

    if (!type || !ALLOWED_MIMES.includes(type.mime)) {
      logger.warn(
        {
          userId: req.user!.id,
          ip: req.ip,
          claimedMime: req.file.mimetype,
          actualMime: type?.mime || "unknown",
        },
        "MALICIOUS_UPLOAD_BLOCKED",
      );
      throw new HttpError(
        400,
        "Invalid file type. Only standard images, PDFs, and Office documents are allowed.",
        "invalid_file_type",
      );
    }

    // ADDED: Check global storage limit before saving to disk and DB
    await assertStorageAvailable(req.file.size);

    const secureFilename = `${crypto.randomBytes(16).toString("hex")}.${type.ext}`;
    const filePath = path.join(UPLOAD_DIR, secureFilename);

    await fs.promises.writeFile(filePath, fileBuffer);

    const attachment = await prisma.$transaction(async (tx) => {
      const a = await tx.attachment.create({
        data: {
          orgId: requireOrgId(),
          taskId: id,
          uploadedById: req.user!.id,
          fileName: req.file!.originalname,
          mimeType: type.mime,
          sizeBytes: req.file!.size,
          storageKey: secureFilename,
        },
        select: ATTACHMENT_SELECT,
      });
      await tx.taskEvent.create({
        data: {
          orgId: requireOrgId(),
          taskId: id,
          actorId: req.user!.id,
          type: "ATTACHED",
          note: req.file!.originalname,
        },
      });
      return a;
    });

    res.status(201).json({ data: attachment });
  }),
);

tasksRouter.get(
  "/:id/attachments",
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const data = await prisma.attachment.findMany({
      where: { taskId: id },
      orderBy: { createdAt: "desc" },
      select: ATTACHMENT_SELECT,
    });
    res.json({ data });
  }),
);

tasksRouter.get(
  "/:id/attachments/:attachmentId/download",
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const attachmentId = pathParam(req, "attachmentId");
    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment || attachment.taskId !== id)
      throw new HttpError(404, "Attachment not found", "not_found");
    const filePath = path.join(UPLOAD_DIR, attachment.storageKey);
    if (!fs.existsSync(filePath)) throw new HttpError(404, "File missing from server", "not_found");

    const safeName = attachment.fileName.replace(/["\r\n\\]/g, "_");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    );
    res.setHeader("Content-Type", attachment.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.sendFile(filePath);
  }),
);

tasksRouter.delete(
  "/:id",
  requireRole("ADMINISTRATOR", "DEAN"),
  asyncHandler(async (req, res) => {
    await softDeleteTask(req.user!, pathParam(req, "id"));
    notificationBus.emit("board-changed");
    res.status(204).end();
  }),
);

tasksRouter.get(
  "/delegations/pending",
  asyncHandler(async (req, res) => {
    const data = await prisma.delegation.findMany({
      where: { delegateId: req.user!.id, status: "PENDING" },
      include: {
        task: {
          select: {
            id: true,
            code: true,
            title: true,
            priority: true,
            dueDate: true,
            status: true,
          },
        },
        delegatedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ data });
  }),
);

tasksRouter.post(
  "/:id/attachments/:attachmentId/signed-url",
  asyncHandler(async (req, res) => {
    const id = pathParam(req, "id");
    const attachmentId = pathParam(req, "attachmentId");

    const task = await prisma.task.findUnique({ where: { id }, include: { delegations: true } });
    if (!task || task.deletedAt) throw new HttpError(404, "Task not found", "not_found");

    if (!(await canViewTask(req.user! as unknown as AuthUser, task))) {
      logSecurityEvent("INVALID_OBJECT_ACCESS", {
        userId: req.user!.id,
        targetId: id,
        ip: req.ip,
      });
      throw new HttpError(403, "Forbidden", "forbidden");
    }

    const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment || attachment.taskId !== id) {
      throw new HttpError(404, "Attachment not found", "not_found");
    }

    const token = signAttachmentToken(attachment.id, req.user!.id, 300);
    const url = `/api/v1/tasks/${id}/attachments/${attachmentId}/view?t=${encodeURIComponent(token)}`;

    res.json({
      data: {
        url,
        mimeType: attachment.mimeType,
        fileName: attachment.fileName,
        expiresIn: 300,
      },
    });
  }),
);

export const tasksPublicRouter = Router();

tasksPublicRouter.get(
  "/:id/attachments/:attachmentId/view",
  asyncHandler(async (req, res) => {
    const token = typeof req.query.t === "string" ? req.query.t : "";
    const decoded = verifyAttachmentToken(token);
    if (!decoded) throw new HttpError(401, "Invalid or expired link", "invalid_token");

    const attachmentId = pathParam(req, "attachmentId");
    const taskId = pathParam(req, "id");
    if (decoded.attachmentId !== attachmentId) {
      throw new HttpError(403, "Token does not match attachment", "forbidden");
    }

    // The link is only as good as the account that requested it: deactivated users lose it.
    const issuer = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { active: true },
    });
    if (!issuer?.active) throw new HttpError(401, "Invalid or expired link", "invalid_token");

    const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment || attachment.taskId !== taskId) {
      throw new HttpError(404, "Attachment not found", "not_found");
    }

    const filePath = path.join(UPLOAD_DIR, attachment.storageKey);
    if (!fs.existsSync(filePath)) throw new HttpError(404, "File missing from server", "not_found");

    const safeName = attachment.fileName.replace(/["\r\n\\]/g, "_");
    res.setHeader("Content-Type", attachment.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.removeHeader("X-Frame-Options");
    res.setHeader(
      "Content-Security-Policy",
      `default-src 'none'; img-src 'self' data:; media-src 'self'; object-src 'self'; frame-ancestors 'self' ${env.WEB_ORIGIN};`,
    );

    res.sendFile(filePath);
  }),
);
