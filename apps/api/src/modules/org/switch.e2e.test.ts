import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { loadEnv } from "../../config/env";
import { prismaUnscoped } from "../../lib/prisma";
import { provisionOrg } from "../../lib/provision";

// TENANCY_TEST=1 DATABASE_URL=... npx vitest run src/modules/org/switch.e2e.test.ts
const app = createApp(loadEnv({ NODE_ENV: "test" } as NodeJS.ProcessEnv));
const PW = "Str0ng-Passw0rd-123";
const tag = Date.now().toString(36);
const em = (n: string) => `${n}-${tag}@sw.test`;
const ids: string[] = [];

async function login(email: string) {
  const r = await request(app).post("/api/v1/auth/login").send({ email, password: PW });
  if (!r.headers["set-cookie"])
    throw new Error("login failed " + r.status + JSON.stringify(r.body));
  return (r.headers["set-cookie"]?.[0] as string | undefined)?.split(";")[0] as string;
}
const get = (c: string, p: string) => request(app).get(`/api/v1${p}`).set("Cookie", c);
const post = (c: string, p: string, b: object) =>
  request(app).post(`/api/v1${p}`).set("Cookie", c).send(b);

describe.skipIf(!process.env.TENANCY_TEST)("parent-org switcher", () => {
  let parent = "",
    kid1 = "",
    kid2 = "",
    other = "";
  let P = "",
    K1 = "",
    O = "";

  beforeAll(async () => {
    const mk = async (n: string, parentId?: string) => {
      const r = await provisionOrg({
        name: `SW ${n} ${tag}`,
        adminName: n,
        adminEmail: em(n),
        adminPassword: PW,
        plan: "BUSINESS",
        parentId,
      });
      ids.push(r.orgId);
      return r.orgId;
    };
    parent = await mk("parent");
    kid1 = await mk("kid1", parent);
    kid2 = await mk("kid2", parent);
    other = await mk("other");
    await prismaUnscoped.office.create({
      data: { orgId: kid1, name: "Kid1 Registry", type: "ADMINISTRATION" },
    });
    await prismaUnscoped.office.create({
      data: { orgId: kid2, name: "Kid2 Registry", type: "ADMINISTRATION" },
    });
    [P, K1, O] = [await login(em("parent")), await login(em("kid1")), await login(em("other"))];
    await prismaUnscoped.user.updateMany({
      where: { email: { in: [em("parent"), em("other")] } },
      data: { twoFactorEnabled: true },
    });
  });

  afterAll(async () => {
    try {
      await prismaUnscoped.session.deleteMany({ where: { user: { orgId: { in: ids } } } });
      await prismaUnscoped.office.deleteMany({ where: { orgId: { in: ids } } });
    } catch {
      /* harmless */
    }
  });

  it("lists only direct children", async () => {
    const r = await get(P, "/org/switch");
    expect(r.body.canSwitch).toBe(true);
    expect(r.body.children.map((c: { id: string }) => c.id).sort()).toEqual([kid1, kid2].sort());
    expect((await get(K1, "/org/switch")).body.canSwitch).toBe(false);
  });

  it("switching needs 2FA", async () => {
    await prismaUnscoped.user.updateMany({
      where: { email: em("parent") },
      data: { twoFactorEnabled: false },
    });
    expect((await post(P, "/org/switch", { orgId: kid1 })).status).toBe(403);
    await prismaUnscoped.user.updateMany({
      where: { email: em("parent") },
      data: { twoFactorEnabled: true },
    });
  });

  it("parent switches into a child, sees only that child's data, and can switch out", async () => {
    expect((await post(P, "/org/switch", { orgId: kid1 })).status).toBe(200);
    const offices = (await get(P, "/offices")).body;
    const names = JSON.stringify(offices);
    expect(names).toContain("Kid1 Registry");
    expect(names).not.toContain("Kid2 Registry");
    expect((await get(P, "/org")).body.organization.id).toBe(kid1);
    expect((await get(P, "/auth/me")).status).toBe(200); // identity still resolves
    expect((await post(P, "/org/switch", { orgId: kid2 })).status).toBe(200); // sibling swap via parent is fine
    expect(JSON.stringify((await get(P, "/offices")).body)).toContain("Kid2 Registry");
    expect((await post(P, "/org/switch", { orgId: null })).status).toBe(200);
    expect((await get(P, "/org")).body.organization.id).toBe(parent);
  });

  it("every switch is audited", async () => {
    const n = await prismaUnscoped.auditLog.count({
      where: {
        action: { in: ["org.switch_in", "org.switch_out"] },
        orgId: { in: [parent, kid1, kid2] },
      },
    });
    expect(n).toBeGreaterThanOrEqual(4);
  });

  it("cannot reach an org that is not a direct child", async () => {
    expect((await post(P, "/org/switch", { orgId: other })).status).toBe(404);
    expect((await post(P, "/org/switch", { orgId: "org_default" })).status).toBe(404);
    expect((await post(O, "/org/switch", { orgId: kid1 })).status).toBe(404);
  });

  it("a sub-org admin cannot go up or sideways", async () => {
    expect((await post(K1, "/org/switch", { orgId: parent })).status).toBeGreaterThanOrEqual(400);
    expect((await post(K1, "/org/switch", { orgId: kid2 })).status).toBeGreaterThanOrEqual(400);
    expect((await get(K1, "/org")).body.organization.id).toBe(kid1);
  });

  it("a forged active org on the session is ignored", async () => {
    await prismaUnscoped.session.updateMany({
      where: { user: { email: em("other") } },
      data: { activeOrgId: kid1 },
    });
    expect((await get(O, "/org")).body.organization.id).toBe(other);
    await prismaUnscoped.session.updateMany({
      where: { user: { email: em("kid1") } },
      data: { activeOrgId: parent },
    });
    expect((await get(K1, "/org")).body.organization.id).toBe(kid1);
  });

  it("roll-up is parent-only counts; suspended child blocks switching", async () => {
    const r = await get(P, "/org/rollup");
    expect(r.status).toBe(200);
    expect(r.body.organizations.length).toBe(2);
    expect((await get(K1, "/org/rollup")).body.organizations).toEqual([]);
    await prismaUnscoped.organization.update({
      where: { id: kid2 },
      data: { status: "SUSPENDED" },
    });
    expect((await post(P, "/org/switch", { orgId: kid2 })).status).toBe(403);
  });
});
