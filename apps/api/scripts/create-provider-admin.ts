/**
 * Creates (or resets) a super-admin in the vendor organisation.
 *   PROVIDER_ADMIN_EMAIL=you@eallif.com PROVIDER_ADMIN_PASSWORD='...' npx tsx scripts/create-provider-admin.ts
 */
import { prismaUnscoped } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/password";
import { passwordSchema } from "../src/lib/password-policy";
import { PROVIDER_ORG_ID } from "../src/lib/plans";

async function main() {
  const email = process.env.PROVIDER_ADMIN_EMAIL?.toLowerCase();
  const password = passwordSchema.parse(process.env.PROVIDER_ADMIN_PASSWORD);
  if (!email) throw new Error("PROVIDER_ADMIN_EMAIL is required");
  const passwordHash = await hashPassword(password);
  await prismaUnscoped.user.upsert({
    where: { email },
    update: { passwordHash, active: true, role: "ADMINISTRATOR", orgId: PROVIDER_ORG_ID },
    create: {
      email,
      passwordHash,
      fullName: "Platform Owner",
      role: "ADMINISTRATOR",
      active: true,
      orgId: PROVIDER_ORG_ID,
    },
  });
  console.warn(`Provider admin ready: ${email}`);
}
main().finally(() => prismaUnscoped.$disconnect());
