import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { loadEnv } from "../../config/env";
import { prismaUnscoped } from "../../lib/prisma";
import { provisionOrg } from "../../lib/provision";

// Needs a migrated + seeded Postgres: TENANCY_TEST=1 DATABASE_URL=... npx vitest run
const app = createApp(loadEnv({ NODE_ENV: "test" } as NodeJS.ProcessEnv));
const PW = "Str0ng-Passw0rd-123";
const tag = Date.now().toString(36);
const A_EMAIL = `a-${tag}@e2e.test`;
const KID_EMAIL = `kid-${tag}@e2e.test`;

async function login(email: string, password = PW) {
  const r = await request(app).post("/api/v1/auth/login").send({ email, password });
  return { res: r, cookie: (r.headers["set-cookie"]?.[0] as string | undefined)?.split(";")[0] };
}
const get = (c: string, p: string) => request(app).get(`/api/v1${p}`).set("Cookie", c);
const send = (m: "post" | "patch", c: string, p: string, b: object) =>
  request(app)[m](`/api/v1${p}`).set("Cookie", c).send(b);

describe.skipIf(!process.env.TENANCY_TEST)("SaaS: plans, sub-orgs, suspension", () => {
  let provider = "";
  let a = "";
  let aOrgId = "";
  let kidOrgId = "";

  afterAll(async () => {
    // audit_logs is append-only (DB trigger), so test orgs that wrote audit rows cannot be removed; ignore.
    try {
      const ids = [aOrgId, kidOrgId].filter(Boolean);
      await prismaUnscoped.session.deleteMany({ where: { user: { orgId: { in: ids } } } });
      await prismaUnscoped.auditLog
        .deleteMany({ where: { orgId: { in: ids } } })
        .catch(() => undefined);
      await prismaUnscoped.invite.deleteMany({ where: { orgId: { in: ids } } });
      await prismaUnscoped.user.deleteMany({ where: { orgId: { in: ids } } });
      await prismaUnscoped.systemSettings.deleteMany({ where: { orgId: { in: ids } } });
      await prismaUnscoped.organization.deleteMany({ where: { id: kidOrgId } });
      await prismaUnscoped.organization.deleteMany({ where: { id: aOrgId } });
    } catch {
      /* leftover test org is harmless */
    }
  });

  it("provider org admin is super admin; customer orgs are isolated", async () => {
    await prismaUnscoped.user.updateMany({ data: { failedLoginCount: 0, lockedUntil: null } });
    const p = await login("owner@eallif.test", "12345678");
    expect(p.cookie).toBeTruthy();
    provider = p.cookie!;
    expect((await get(provider, "/org")).body.isProvider).toBe(true);

    expect((await request(app).post("/api/v1/signup").send({})).status).toBe(404); // no free signup any more
    // The default org's admin (UoG) is a customer, NOT a super admin.
    const uog = await login("admin@mail.com", "12345678");
    expect((await get(uog.cookie!, "/org")).body.isProvider).toBe(false);
    expect((await get(uog.cookie!, "/org/all")).status).toBe(403);

    ({ orgId: aOrgId } = await provisionOrg({
      name: `E2E Org ${tag}`,
      adminName: "Org A Admin",
      adminEmail: A_EMAIL,
      adminPassword: PW,
    }));

    const l = await login(A_EMAIL);
    expect(l.cookie).toBeTruthy();
    a = l.cookie!;
    // Inviting is a high-risk action: the admin must have 2FA on (product policy).
    await prismaUnscoped.user.updateMany({
      where: { email: A_EMAIL },
      data: { twoFactorEnabled: true },
    });
    const org = (await get(a, "/org")).body;
    expect(org.organization.plan).toBe("FREE");
    expect(org.isProvider).toBe(false);
    expect(org.limits.users).toBe(5);
    expect((await get(a, "/org/all")).status).toBe(403);
    const users = (await get(a, "/users")).body.data as { email: string }[];
    expect(users.map((u) => u.email)).toEqual([A_EMAIL]); // sees none of the vendor's users
  });

  it("org admin can rename roles (display only) and reset them", async () => {
    const r1 = await send("patch", a, "/org", {
      roleLabels: { DEAN: "Managing Director", LAB_TECHNICIAN: "  " },
    });
    expect(r1.status).toBe(200);
    expect(r1.body.organization.roleLabels).toEqual({ DEAN: "Managing Director" }); // blanks dropped
    const me = await get(a, "/auth/me");
    expect(me.body.data.organization.roleLabels).toEqual({ DEAN: "Managing Director" });
    expect((await send("patch", a, "/org", { roleLabels: { HACKER: "x" } })).status).toBe(400);
    const r2 = await send("patch", a, "/org", { roleLabels: null });
    expect(r2.body.organization.roleLabels).toBeNull();
  });

  it("enforces the FREE user limit on invites", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await send("post", a, "/users/invite", {
        email: `inv${i}-${tag}@e2e.test`,
        role: "FACULTY_COORDINATOR",
        fullName: `Invitee ${i}`,
      });
      codes.push(r.status);
    }
    // admin(1) + 4 invites = 5 → the 5th invite must be refused with plan_limit
    expect(codes.slice(0, 4).every((c) => c < 300)).toBe(true);
    expect(codes[4]).toBe(402);
  });

  it("blocks sub-organisations on FREE, allows them after an upgrade", async () => {
    const body = {
      name: `Kid ${tag}`,
      adminName: "Kid Admin",
      adminEmail: KID_EMAIL,
      adminPassword: PW,
    };
    const denied = await send("post", a, "/org/children", body);
    expect(denied.status).toBe(402);
    expect(denied.body.code ?? denied.body.error).toMatch(/plan_limit/);

    const up = await send("patch", provider, `/org/all/${aOrgId}`, { plan: "BUSINESS" });
    expect(up.status).toBe(200);
    const ok = await send("post", a, "/org/children", body);
    expect(ok.status).toBe(201);
    kidOrgId = ok.body.organizations[0].id;

    const kid = await login(KID_EMAIL);
    expect(kid.cookie).toBeTruthy();
    // sub-org is its own tenant: sees only itself, cannot create grand-children
    const kidUsers = (await get(kid.cookie!, "/users")).body.data as { email: string }[];
    expect(kidUsers.map((u) => u.email)).toEqual([KID_EMAIL]);
    expect(
      (await send("post", kid.cookie!, "/org/children", { ...body, adminEmail: `x-${KID_EMAIL}` }))
        .status,
    ).toBe(403);
  });

  it("parent can suspend a sub-org; vendor can suspend the parent (cascades)", async () => {
    expect(
      (await send("patch", a, `/org/children/${kidOrgId}`, { status: "SUSPENDED" })).status,
    ).toBe(200);
    const k = await login(KID_EMAIL);
    expect(k.res.status).toBe(403);
    expect(k.res.body.code ?? k.res.body.error).toMatch(/org_suspended/);
    await send("patch", a, `/org/children/${kidOrgId}`, { status: "ACTIVE" });
    expect((await login(KID_EMAIL)).cookie).toBeTruthy();

    await send("patch", provider, `/org/all/${aOrgId}`, { status: "SUSPENDED" });
    expect((await get(a, "/org")).status).toBe(403); // existing session is cut off
    const l = await login(A_EMAIL);
    expect(l.res.status).toBe(403);
    expect((await login(KID_EMAIL)).res.status).toBe(403); // child of a suspended parent
    await send("patch", provider, `/org/all/${aOrgId}`, { status: "ACTIVE" });
  });

  it("stores a logo and rejects bad ones", async () => {
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const a2 = a; // 2FA is on for this admin now, so reuse the existing session
    const ok = await send("patch", a2, "/org", { name: `E2E Renamed ${tag}`, logoUrl: png });
    expect(ok.status).toBe(200);
    expect(ok.body.organization.logoUrl).toBe(png);
    expect(
      (await send("patch", a2, "/org", { logoUrl: "https://evil.example/x.png" })).status,
    ).toBe(400);
    expect(
      (await send("patch", a2, "/org", { logoUrl: "data:image/svg+xml;base64,PHN2Zz4=" })).status,
    ).toBe(400);
  });
});
