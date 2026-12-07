-- Extra app settings: organization profile, regional format, Excel export look, plan and billing details.
ALTER TABLE "SystemSettings" ADD COLUMN IF NOT EXISTS "appConfig" JSONB NOT NULL DEFAULT '{}';
