-- University of Hargeisa workspace code: uog -> uoh
UPDATE "organizations" SET "slug" = 'uoh' WHERE "id" = 'org_default' AND "slug" IN ('uog','default')
  AND NOT EXISTS (SELECT 1 FROM "organizations" WHERE "slug" = 'uoh');
