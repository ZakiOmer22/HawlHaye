import { randomUUID } from "node:crypto";
import { prismaUnscoped } from "./prisma";
import { HttpError } from "../middleware/errors";
import { hashPassword } from "./password";
import type { Edition, Plan } from "../generated/prisma/client";

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "org";

/** Creates org + settings + first administrator. Used by provider approval and sub-organisations. */
export async function provisionOrg(input: {
  name: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  mustChangePassword?: boolean;
  parentId?: string;
  plan?: Plan;
  edition?: Edition;
  paidUntil?: Date | null;
  trialDays?: number;
}) {
  const email = input.adminEmail.toLowerCase();
  if (await prismaUnscoped.user.findUnique({ where: { email } })) {
    throw new HttpError(409, "An account with this email already exists", "conflict");
  }
  const passwordHash = await hashPassword(input.adminPassword);
  const base = slugify(input.name);
  let slug = base;
  for (let i = 2; await prismaUnscoped.organization.findUnique({ where: { slug } }); i++)
    slug = `${base}-${i}`;
  const letters =
    input.name
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase()
      .slice(0, 6) || "ORG";
  let codePrefix = letters;
  for (let i = 2; await prismaUnscoped.organization.findUnique({ where: { codePrefix } }); i++) {
    codePrefix = `${letters.slice(0, 5)}${i}`;
  }
  const orgId = `org_${randomUUID()}`;
  const user = await prismaUnscoped.$transaction(async (tx) => {
    await tx.organization.create({
      data: {
        id: orgId,
        name: input.name,
        slug,
        codePrefix,
        plan: input.plan ?? "FREE",
        edition: input.edition ?? "EDUCATION",
        paidUntil: input.paidUntil ?? null,
        parentId: input.parentId ?? null,
        trialEndsAt: input.trialDays ? new Date(Date.now() + input.trialDays * 86400_000) : null,
      },
    });
    await tx.systemSettings.create({
      data: { id: `settings_${orgId}`, orgId, universityName: input.name },
    });
    // Business orgs start with sensible departments and categories instead of faculties and labs.
    if ((input.edition ?? "EDUCATION") === "BUSINESS") {
      await tx.office.createMany({
        data: [
          { orgId, name: "Sales", type: "FACULTY" },
          { orgId, name: "Operations", type: "LABS" },
          { orgId, name: "Finance & Admin", type: "ADMINISTRATION" },
        ],
      });
      await tx.category.createMany({
        data: [
          { orgId, name: "Client work", color: "#3b82f6" },
          { orgId, name: "Internal", color: "#8b5cf6" },
          { orgId, name: "Finance", color: "#10b981" },
          { orgId, name: "HR", color: "#f59e0b" },
        ],
      });
    }
    return tx.user.create({
      data: {
        orgId,
        email,
        passwordHash,
        fullName: input.adminName,
        role: "ADMINISTRATOR",
        active: true,
        mustChangePassword: input.mustChangePassword ?? false,
      },
      select: { id: true },
    });
  });
  return { orgId, slug, adminId: user.id };
}
