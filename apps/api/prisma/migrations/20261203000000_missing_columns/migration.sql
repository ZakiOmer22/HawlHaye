-- These columns existed in schema.prisma but were never migrated, so a database built only from
-- migrations (production) lacked them. IF NOT EXISTS keeps this safe on databases that already have them.
ALTER TABLE "TwoFactorChallenge" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "daily_reports" ADD COLUMN IF NOT EXISTS "attachmentUrl" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "twoFactorLastStep" INTEGER;
