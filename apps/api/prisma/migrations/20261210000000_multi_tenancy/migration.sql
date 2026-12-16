-- Multi-tenancy (SaaS): organizations + orgId on every tenant-owned table.
-- Existing data is moved into one "default" organization, so a running single-institution install
-- keeps working unchanged. Safe to run once; idempotent guards are not needed (Prisma tracks it).

CREATE TYPE "Plan" AS ENUM ('FREE', 'STARTER', 'BUSINESS', 'ENTERPRISE');
CREATE TYPE "OrgStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

CREATE TABLE "organizations" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "codePrefix" TEXT NOT NULL,
  "plan" "Plan" NOT NULL DEFAULT 'FREE',
  "status" "OrgStatus" NOT NULL DEFAULT 'ACTIVE',
  "trialEndsAt" TIMESTAMP(3),
  "logoUrl" TEXT,
  "parentId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "organizations_parentId_idx" ON "organizations"("parentId");
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");
CREATE UNIQUE INDEX "organizations_codePrefix_key" ON "organizations"("codePrefix");

-- The organization that owns all pre-existing data.
INSERT INTO "organizations" ("id", "name", "slug", "codePrefix", "plan", "status", "updatedAt")
VALUES (
  'org_default',
  COALESCE((SELECT "universityName" FROM "SystemSettings" WHERE "id" = 'global'), 'Default organization'),
  'default',
  'CECIT',
  'ENTERPRISE',
  'ACTIVE',
  CURRENT_TIMESTAMP
);

ALTER TABLE "organizations" ADD CONSTRAINT "organizations_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "offices" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "offices" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "offices" ADD CONSTRAINT "offices_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "offices_orgId_idx" ON "offices"("orgId");

ALTER TABLE "categories" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "categories" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "categories" ADD CONSTRAINT "categories_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "categories_orgId_idx" ON "categories"("orgId");

ALTER TABLE "users" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "users" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "users" ADD CONSTRAINT "users_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "users_orgId_idx" ON "users"("orgId");

ALTER TABLE "administrator_assignments" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "administrator_assignments" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "administrator_assignments" ADD CONSTRAINT "administrator_assignments_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "administrator_assignments_orgId_idx" ON "administrator_assignments"("orgId");

ALTER TABLE "daily_reports" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "daily_reports" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "daily_reports_orgId_idx" ON "daily_reports"("orgId");

ALTER TABLE "tasks" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "tasks" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "tasks_orgId_idx" ON "tasks"("orgId");

ALTER TABLE "delegations" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "delegations" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "delegations" ADD CONSTRAINT "delegations_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "delegations_orgId_idx" ON "delegations"("orgId");

ALTER TABLE "comments" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "comments" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "comments" ADD CONSTRAINT "comments_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "comments_orgId_idx" ON "comments"("orgId");

ALTER TABLE "attachments" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "attachments" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "attachments_orgId_idx" ON "attachments"("orgId");

ALTER TABLE "task_events" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "task_events" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "task_events_orgId_idx" ON "task_events"("orgId");

ALTER TABLE "audit_logs" ADD COLUMN "orgId" TEXT DEFAULT 'org_default';
ALTER TABLE "audit_logs" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "audit_logs_orgId_idx" ON "audit_logs"("orgId");

ALTER TABLE "notifications" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "notifications" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "notifications_orgId_idx" ON "notifications"("orgId");

ALTER TABLE "invites" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "invites" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "invites" ADD CONSTRAINT "invites_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "invites_orgId_idx" ON "invites"("orgId");

ALTER TABLE "SystemSettings" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "SystemSettings" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "SystemSettings" ADD CONSTRAINT "SystemSettings_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "SystemSettings_orgId_key" ON "SystemSettings"("orgId");

ALTER TABLE "Ticket" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "Ticket" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Ticket_orgId_idx" ON "Ticket"("orgId");

ALTER TABLE "TicketReply" ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'org_default';
ALTER TABLE "TicketReply" ALTER COLUMN "orgId" DROP DEFAULT;
ALTER TABLE "TicketReply" ADD CONSTRAINT "TicketReply_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "TicketReply_orgId_idx" ON "TicketReply"("orgId");

-- Names are unique per organization, not globally.
DROP INDEX "offices_name_key";
CREATE UNIQUE INDEX "offices_orgId_name_key" ON "offices"("orgId", "name");
DROP INDEX "categories_name_key";
CREATE UNIQUE INDEX "categories_orgId_name_key" ON "categories"("orgId", "name");

