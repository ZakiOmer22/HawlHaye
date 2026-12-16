-- Per-organisation display names for roles (display only; permissions stay tied to the role).
ALTER TABLE "organizations" ADD COLUMN "roleLabels" JSONB;
