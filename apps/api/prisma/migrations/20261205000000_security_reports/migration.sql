-- Saved report style templates and stored security check-up runs.
CREATE TABLE "report_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "style" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_templates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "report_templates_name_key" ON "report_templates"("name");

CREATE TABLE "security_scans" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startedById" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "meta" JSONB NOT NULL,
    "style" JSONB NOT NULL,
    "log" JSONB NOT NULL,
    "results" JSONB NOT NULL,

    CONSTRAINT "security_scans_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "security_scans_startedAt_idx" ON "security_scans"("startedAt");
