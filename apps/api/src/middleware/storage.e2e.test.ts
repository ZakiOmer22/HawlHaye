import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prismaUnscoped } from "../lib/prisma";
import { provisionOrg } from "../lib/provision";
import { runAsTenant } from "../lib/tenant";
import { assertStorageAvailable } from "./upload";

// TENANCY_TEST=1 DATABASE_URL=... npx vitest run src/middleware/storage.e2e.test.ts
const tag = Date.now().toString(36);
const MB = 1024 * 1024;
let a = "",
  b = "";

describe.skipIf(!process.env.TENANCY_TEST)("per-organisation storage limit", () => {
  beforeAll(async () => {
    const mk = async (n: string) =>
      (
        await provisionOrg({
          name: `ST ${n} ${tag}`,
          adminName: n,
          adminEmail: `${n}-${tag}@st.test`,
          adminPassword: "Str0ng-Passw0rd-123",
          plan: "FREE",
        })
      ).orgId;
    a = await mk("a");
    b = await mk("b");
    const admin = await prismaUnscoped.user.findFirstOrThrow({ where: { orgId: a } });
    // 1 GB plan; org A has already stored 1000 MB (FK checks skipped: this only needs the size rows)
    await prismaUnscoped.$transaction([
      prismaUnscoped.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`),
      prismaUnscoped.$executeRawUnsafe(
        `INSERT INTO attachments ("orgId","id","taskId","uploadedById","fileName","mimeType","sizeBytes","storageKey") VALUES ($1,$2,'t','${admin.id}','x.pdf','application/pdf',${1000 * MB},$3)`,
        a,
        `att-${tag}`,
        `key-${tag}`,
      ),
    ]);
  });
  afterAll(async () => {
    await prismaUnscoped
      .$executeRawUnsafe(`DELETE FROM attachments WHERE id = 'att-${tag}'`)
      .catch(() => {});
  });

  it("blocks the full organisation, not the other one", async () => {
    await expect(runAsTenant(a, () => assertStorageAvailable(50 * MB))).rejects.toMatchObject({
      status: 413,
    });
    await expect(runAsTenant(b, () => assertStorageAvailable(50 * MB))).resolves.toBeUndefined();
  });
  it("small files still fit until the limit", async () => {
    await expect(runAsTenant(a, () => assertStorageAvailable(10 * MB))).resolves.toBeUndefined();
  });
  it("buying an add-on lifts the limit for that organisation only", async () => {
    await prismaUnscoped.organization.update({ where: { id: a }, data: { storageAddonMb: 1024 } });
    await expect(runAsTenant(a, () => assertStorageAvailable(50 * MB))).resolves.toBeUndefined();
  });
});
