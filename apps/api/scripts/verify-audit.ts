#!/usr/bin/env node
import { verifyAuditChain } from "../src/lib/audit";
import { prismaUnscoped } from "../src/lib/prisma";

(async () => {
  // One chain per organisation, plus the platform chain (orgId null).
  const orgs = await prismaUnscoped.organization.findMany({ select: { id: true } });
  const chains: (string | null)[] = [null, ...orgs.map((o) => o.id)];
  let failed = false;
  for (const orgId of chains) {
    const result = await verifyAuditChain(undefined, orgId);
    if (!result.ok) {
      failed = true;
      console.error(JSON.stringify({ event: "AUDIT_CHAIN_BROKEN", orgId, ...result }));
    } else {
      process.stdout.write(JSON.stringify({ event: "AUDIT_CHAIN_OK", orgId, ...result }) + "\n");
    }
  }
  await prismaUnscoped.$disconnect();
  process.exit(failed ? 1 : 0);
})().catch(async (err) => {
  console.error(err);
  await prismaUnscoped.$disconnect();
  process.exit(1);
});
