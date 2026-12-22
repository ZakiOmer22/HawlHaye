-- New built-in role and a per-organisation access config (permission overrides + feature switches).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'OFFICE_ADMIN';
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "access" JSONB;
