import multer from "multer";
import { safeFromBuffer } from "../lib/safe-file-type";
import { HttpError } from "./errors";
import { prisma } from "../lib/prisma";
import { getSystemSettings } from "./settings";
import { prismaUnscoped } from "../lib/prisma";
import { requireOrgId } from "../lib/tenant";
import { PLAN_LIMITS } from "../lib/plans";

// Store in memory first so we can inspect the binary signature before saving to disk/S3
const storage = multer.memoryStorage();

export const uploadAttachment = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB max file size
    files: 1, // Only 1 file per request
  },
});

const ALLOWED_MIMES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

export async function validateFileMagicBytes(fileBuffer: Buffer) {
  const type = await safeFromBuffer(fileBuffer);

  if (!type || !ALLOWED_MIMES.includes(type.mime)) {
    throw new HttpError(
      400,
      "Invalid file type. Only PDF, images, and office documents are allowed.",
      "invalid_file_type",
    );
  }

  return type;
}

/** Storage is limited PER ORGANISATION: plan allowance plus any add-on bought. Other organisations are never affected. */
export async function assertStorageAvailable(additionalBytes: number) {
  const settings = await getSystemSettings();
  const org = await prismaUnscoped.organization.findUnique({
    where: { id: requireOrgId() },
    select: { plan: true, storageAddonMb: true },
  });
  const planMb = org ? PLAN_LIMITS[org.plan].storageMb + (org.storageAddonMb ?? 0) : Infinity;
  // Unlimited plans fall back to the platform-wide safety cap from system settings.
  const limitMb = Number.isFinite(planMb) ? planMb : (settings?.storageLimitMb ?? 10240);
  const limitBytes = BigInt(Math.round(limitMb)) * 1024n * 1024n;

  // `prisma` here is tenant-scoped, so this sums only the current organisation's files.
  const agg = await prisma.attachment.aggregate({ _sum: { sizeBytes: true } });
  const usedBytes = BigInt(agg._sum.sizeBytes ?? 0);

  if (usedBytes + BigInt(additionalBytes) > limitBytes) {
    throw new HttpError(
      413,
      "Your organisation has used all of its storage. Ask your administrator to upgrade the plan or add storage.",
      "storage_limit_exceeded",
    );
  }
}
