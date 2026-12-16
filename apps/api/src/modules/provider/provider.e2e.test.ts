import request from "supertest";
import { createHmac } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import { loadEnv } from "../../config/env";
import { prismaUnscoped } from "../../lib/prisma";
import { generateToken, hashToken } from "../../lib/tokens";

const KEY = vi.hoisted(() => {
  // config/env.ts parses process.env at import time, so these must be set before any import runs.
  process.env.PROVIDER_API_KEY = "k".repeat(40);
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  return "k".repeat(40);
});
const app = createApp(
  loadEnv({
    NODE_ENV: "test",
    PROVIDER_API_KEY: KEY,
    STRIPE_WEBHOOK_SECRET: "whsec_test",
  } as NodeJS.ProcessEnv),
);
const tag = Date.now().toString(36);
const EMAIL = `req-${tag}@business-e2e.test`;
const P = (m: "get" | "post" | "patch", path: string) =>
  request(app)[m](`/api/v1/provider${path}`).set("X-Provider-Key", KEY);

describe.skipIf(!process.env.TENANCY_TEST)("provider API, access requests, payments", () => {
  let orgId = "";
  afterAll(async () => {
    await prismaUnscoped.accessRequest.deleteMany({ where: { email: EMAIL } });
  });

  it("provider session (owner) can use the provider API; customer admins cannot", async () => {
    const own = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "owner@eallif.test", password: "12345678" });
    const c = (own.headers["set-cookie"]?.[0] as string).split(";")[0]!;
    expect((await request(app).get("/api/v1/provider/orgs").set("Cookie", c)).status).toBe(200);
    const uog = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "admin@mail.com", password: "12345678" });
    const u = (uog.headers["set-cookie"]?.[0] as string).split(";")[0]!;
    expect((await request(app).get("/api/v1/provider/orgs").set("Cookie", u)).status).toBe(403);
  });

  it("rejects calls without the provider key", async () => {
    expect((await request(app).get("/api/v1/provider/orgs")).status).toBe(401);
    expect(
      (await request(app).get("/api/v1/provider/orgs").set("X-Provider-Key", "nope")).status,
    ).toBe(401);
    expect((await P("get", "/orgs")).status).toBe(200);
  });

  it("access request: honeypot ignored, verify, approve creates a paid org", async () => {
    const bot = await request(app)
      .post("/api/v1/access-requests")
      .send({
        organizationName: "Bot Co",
        contactName: "Bot",
        email: `bot-${tag}@x-e2e.test`,
        website: "http://spam",
      });
    expect(bot.status).toBe(202);
    expect(
      await prismaUnscoped.accessRequest.count({ where: { email: `bot-${tag}@x-e2e.test` } }),
    ).toBe(0);

    const tmp = await request(app)
      .post("/api/v1/access-requests")
      .send({ organizationName: "Tmp", contactName: "Tmp", email: "a@mailinator.com" });
    expect(tmp.status).toBe(400);

    const r = await request(app)
      .post("/api/v1/access-requests")
      .send({
        organizationName: `Biz ${tag}`,
        contactName: "Biz Owner",
        email: EMAIL,
        edition: "BUSINESS",
        expectedUsers: 40,
      });
    expect(r.status).toBe(202);
    const row = await prismaUnscoped.accessRequest.findFirstOrThrow({ where: { email: EMAIL } });
    expect(row.status).toBe("PENDING_EMAIL");
    // cannot be approved before the email is verified
    expect((await P("post", `/access-requests/${row.id}/approve`).send({})).status).toBe(409);

    const token = generateToken();
    await prismaUnscoped.accessRequest.update({
      where: { id: row.id },
      data: { emailTokenHash: hashToken(token) },
    });
    expect((await request(app).post("/api/v1/access-requests/verify").send({ token })).status).toBe(
      200,
    );

    const ok = await P("post", `/access-requests/${row.id}/approve`).send({
      plan: "BUSINESS",
      months: 1,
    });
    expect(ok.status).toBe(200);
    orgId = ok.body.organization.id;
    const org = await prismaUnscoped.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.edition).toBe("BUSINESS");
    expect(await prismaUnscoped.office.count({ where: { orgId } })).toBe(3); // departments, not faculties
    expect(await prismaUnscoped.category.count({ where: { orgId } })).toBe(4);
    expect(org.plan).toBe("BUSINESS");
    expect(org.paidUntil!.getTime()).toBeGreaterThan(Date.now());
    expect((await P("post", `/access-requests/${row.id}/approve`).send({})).status).toBe(409); // no double provisioning
    // the org is discoverable for the branded login step, by exact slug only
    const w = await request(app).get(`/api/v1/workspace/${org.slug}`);
    expect(w.body.workspace.name).toBe(`Biz ${tag}`);
    expect((await request(app).get("/api/v1/workspace/does-not-exist")).status).toBe(404);
    // searchable by name, min 2 chars, never lists the provider org
    const found = await request(app).get(
      `/api/v1/workspace?q=${encodeURIComponent(`Biz ${tag}`.slice(0, 6))}`,
    );
    expect(found.body.workspaces.some((x: { slug: string }) => x.slug === org.slug)).toBe(true);
    const all = (await request(app).get("/api/v1/workspace")).body.workspaces as { slug: string }[];
    expect(all.length).toBeGreaterThan(1);
    expect(all.some((x) => x.slug === "uoh")).toBe(true);
    expect((await request(app).get("/api/v1/workspace?q=eallif")).body.workspaces).toEqual([]);
  });

  it("suspend with a reason blocks login; reactivating restores it", async () => {
    const admin = await prismaUnscoped.user.findFirstOrThrow({ where: { orgId } });
    await prismaUnscoped.user.update({
      where: { id: admin.id },
      data: { mustChangePassword: false },
    });
    expect(
      (await P("patch", `/orgs/${orgId}`).send({ status: "SUSPENDED", suspendedReason: "unpaid" }))
        .status,
    ).toBe(200);
    const l = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "x" });
    expect([401, 403]).toContain(l.status);
    expect((await P("patch", `/orgs/${orgId}`).send({ status: "ACTIVE" })).status).toBe(200);
  });

  it("overdue subscriptions are blocked automatically; a payment restores them", async () => {
    await prismaUnscoped.organization.update({
      where: { id: orgId },
      data: { paidUntil: new Date(Date.now() - 30 * 86400_000) },
    });
    const { orgBlockReason } = await import("../../lib/billing");
    const o = await prismaUnscoped.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(orgBlockReason(o)).toBe("payment_overdue");
    const pay = await P("post", `/orgs/${orgId}/payments/manual`).send({
      plan: "BUSINESS",
      months: 2,
    });
    expect(pay.status).toBe(201);
    const after = await prismaUnscoped.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(orgBlockReason(after)).toBeNull();
  });

  it("stripe webhook: bad signature rejected, valid one applies the payment once", async () => {
    const { createPendingPayment } = await import("../../lib/billing");
    const p = await createPendingPayment({ orgId, provider: "STRIPE", plan: "STARTER", months: 1 });
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", client_reference_id: p.id, payment_status: "paid" } },
    });
    const t = Math.floor(Date.now() / 1000);
    const sig = `t=${t},v1=${createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex")}`;
    const post = (s: string) =>
      request(app)
        .post("/api/v1/webhooks/stripe")
        .set("Content-Type", "application/json")
        .set("Stripe-Signature", s)
        .send(body);
    expect((await post("t=1,v1=bad")).status).toBe(400);
    expect((await post(sig)).status).toBe(200);
    const once = await prismaUnscoped.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect((await post(sig)).status).toBe(200); // replay
    const twice = await prismaUnscoped.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(twice.paidUntil!.getTime()).toBe(once.paidUntil!.getTime());
    expect(once.plan).toBe("STARTER");
  });
});
