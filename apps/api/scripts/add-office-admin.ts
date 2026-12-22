/**
 * Adds ONE demo Office Admin (office@mail.com / 12345678) to an existing database.
 * Safe: it only creates or updates that single user. It never deletes or resets anything.
 * Run from apps/api:  npx tsx scripts/add-office-admin.ts
 */
import { prismaUnscoped } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/password";

async function main(): Promise<void> {
  const org =
    (await prismaUnscoped.organization.findUnique({ where: { slug: "uoh" } })) ??
    (await prismaUnscoped.organization.findUnique({ where: { id: "org_default" } }));
  if (!org) throw new Error("Organisation not found (looked for slug 'uoh' and id 'org_default').");

  const office =
    (await prismaUnscoped.office.findFirst({ where: { orgId: org.id, type: "LABS" } })) ??
    (await prismaUnscoped.office.findFirst({ where: { orgId: org.id } }));

  const passwordHash = await hashPassword("12345678");
  const user = await prismaUnscoped.user.upsert({
    where: { email: "office@mail.com" },
    update: { role: "OFFICE_ADMIN", officeId: office?.id ?? null, active: true, orgId: org.id },
    create: {
      orgId: org.id,
      email: "office@mail.com",
      fullName: "Office Admin",
      role: "OFFICE_ADMIN",
      officeId: office?.id ?? null,
      passwordHash,
      active: true,
    },
  });
  console.log(
    `Office Admin ready: ${user.email} (org ${org.slug}, office ${office?.name ?? "none"})`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prismaUnscoped.$disconnect());
