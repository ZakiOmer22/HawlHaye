-- Billing, editions and access requests.
CREATE TYPE "Edition" AS ENUM ('EDUCATION', 'BUSINESS');
CREATE TYPE "AccessRequestStatus" AS ENUM ('PENDING_EMAIL', 'PENDING_REVIEW', 'APPROVED', 'REJECTED');
CREATE TYPE "PayProvider" AS ENUM ('STRIPE', 'WAAFI', 'MANUAL');
CREATE TYPE "PayStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

ALTER TABLE "organizations" ADD COLUMN "edition" "Edition" NOT NULL DEFAULT 'EDUCATION';
ALTER TABLE "organizations" ADD COLUMN "paidUntil" TIMESTAMP(3);
ALTER TABLE "organizations" ADD COLUMN "suspendedReason" TEXT;

CREATE TABLE "access_requests" (
  "id" TEXT NOT NULL,
  "organizationName" TEXT NOT NULL,
  "contactName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "edition" "Edition" NOT NULL DEFAULT 'EDUCATION',
  "expectedUsers" INTEGER,
  "message" TEXT,
  "status" "AccessRequestStatus" NOT NULL DEFAULT 'PENDING_EMAIL',
  "emailTokenHash" TEXT NOT NULL,
  "emailTokenExpiresAt" TIMESTAMP(3) NOT NULL,
  "emailVerifiedAt" TIMESTAMP(3),
  "ip" TEXT,
  "reviewNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "orgId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "access_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "access_requests_emailTokenHash_key" ON "access_requests"("emailTokenHash");
CREATE INDEX "access_requests_email_idx" ON "access_requests"("email");
CREATE INDEX "access_requests_status_idx" ON "access_requests"("status");

CREATE TABLE "payments" (
  "id" TEXT NOT NULL,
  "orgId" TEXT NOT NULL,
  "provider" "PayProvider" NOT NULL,
  "plan" "Plan" NOT NULL,
  "months" INTEGER NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "status" "PayStatus" NOT NULL DEFAULT 'PENDING',
  "externalRef" TEXT,
  "payerPhone" TEXT,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payments_orgId_idx" ON "payments"("orgId");
CREATE INDEX "payments_externalRef_idx" ON "payments"("externalRef");
ALTER TABLE "payments" ADD CONSTRAINT "payments_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The vendor (eALIF) organisation: its administrators are the platform super admins.
INSERT INTO "organizations" ("id","name","slug","codePrefix","plan","status","edition","updatedAt")
VALUES ('org_eallif','eALIF','eallif','EALIF','ENTERPRISE','ACTIVE','BUSINESS',CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- The original customer is the University of Hargeisa: give it a proper workspace code.
UPDATE "organizations" SET "slug" = 'uog' WHERE "id" = 'org_default' AND "slug" = 'default'
  AND NOT EXISTS (SELECT 1 FROM "organizations" WHERE "slug" = 'uog');
UPDATE "organizations" SET "name" = 'University of Hargeisa' WHERE "id" = 'org_default' AND "name" = 'Default organization';
