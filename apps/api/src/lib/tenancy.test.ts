import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, prismaUnscoped } from "./prisma";
import { runAsTenant } from "./tenant";

// Needs a migrated Postgres: TENANCY_TEST=1 DATABASE_URL=... npx vitest run src/lib/tenancy.test.ts
describe.skipIf(!process.env.TENANCY_TEST)("tenant isolation", () => {
  const A = "org_test_a";
  const B = "org_test_b";

  beforeAll(async () => {
    for (const [id, p] of [
      [A, "TA"],
      [B, "TB"],
    ] as const) {
      await prismaUnscoped.organization.upsert({
        where: { id },
        update: {},
        create: { id, name: id, slug: id, codePrefix: p },
      });
    }
  });

  afterAll(async () => {
    await prismaUnscoped.task.deleteMany({ where: { orgId: { in: [A, B] } } });
    await prismaUnscoped.user.deleteMany({ where: { orgId: { in: [A, B] } } });
    await prismaUnscoped.office.deleteMany({ where: { orgId: { in: [A, B] } } });
    await prismaUnscoped.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prismaUnscoped.$disconnect();
  });

  it("allows the same office name in two orgs, and scopes reads", async () => {
    const mk = (org: string) =>
      runAsTenant(
        org,
        async () =>
          await prisma.office.create({
            data: { orgId: org, name: "Registry", type: "ADMINISTRATION" },
          }),
      );
    const oa = await mk(A);
    const ob = await mk(B);
    expect(oa.id).not.toBe(ob.id);

    const seenByA = await runAsTenant(A, async () => await prisma.office.findMany());
    expect(seenByA.map((o) => o.id)).toEqual([oa.id]);
    expect(
      await runAsTenant(A, async () => await prisma.office.findUnique({ where: { id: ob.id } })),
    ).toBeNull();
    expect(await runAsTenant(B, async () => await prisma.office.count())).toBe(1);
  });

  it("blocks cross-tenant update and delete", async () => {
    const ob = await runAsTenant(B, async () => await prisma.office.findFirstOrThrow());
    const upd = await runAsTenant(
      A,
      async () =>
        await prisma.office.updateMany({ where: { id: ob.id }, data: { name: "hacked" } }),
    );
    expect(upd.count).toBe(0);
    const del = await runAsTenant(
      A,
      async () => await prisma.office.deleteMany({ where: { id: ob.id } }),
    );
    expect(del.count).toBe(0);
    expect((await prismaUnscoped.office.findUnique({ where: { id: ob.id } }))?.name).toBe(
      "Registry",
    );
  });

  it("stamps orgId on create even if the caller omits or forges it", async () => {
    const o = await runAsTenant(
      A,
      async () =>
        await prisma.office.create({ data: { orgId: B, name: "Forged", type: "ADMINISTRATION" } }),
    );
    expect(o.orgId).toBe(A);
  });
});
