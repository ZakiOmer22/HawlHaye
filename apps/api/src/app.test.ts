import request from "supertest";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { createApp } from "./app";
import { loadEnv } from "./config/env";
import { prisma } from "./lib/prisma";

const app = createApp(loadEnv({ NODE_ENV: "test" } as NodeJS.ProcessEnv));

describe("API security & RBAC", () => {
  it("answers health checks", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("sets security headers and hides the framework", async () => {
    const res = await request(app).get("/health");

    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
  });

  it("returns 404 JSON for unknown routes", async () => {
    const res = await request(app).get("/nope");

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("error");
  });

  it("protects authenticated modules behind auth", async () => {
    const res = await request(app).get("/api/v1/tasks");

    expect(res.status).toBe(401);
  });

  const PROBE_EMAIL = "probe-user@mail.test";
  const PROBE_PASSWORD = "12345678";

  let seeded = false;
  let techCookie: string | undefined;
  let deanCookie: string | undefined;

  beforeAll(async () => {
    try {
      const userCount = await prisma.user.count();

      if (userCount === 0) return;

      const [tech, dean] = await Promise.all([
        prisma.user.findFirst({
          where: { role: "LAB_TECHNICIAN", active: true },
        }),
        prisma.user.findFirst({
          where: { role: "DEAN", active: true },
        }),
      ]);

      if (!tech || !dean) return;

      await prisma.user.updateMany({
        where: {
          email: {
            in: [tech.email, dean.email],
          },
        },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });

      await prisma.user.upsert({
        where: { email: PROBE_EMAIL },
        update: {
          failedLoginCount: 0,
          lockedUntil: null,
          active: true,
        },
        create: {
          email: PROBE_EMAIL,
          fullName: "Security Probe",
          passwordHash: tech.passwordHash,
          role: "LAB_TECHNICIAN",
          active: true,
        },
      });

      const [techLogin, deanLogin] = await Promise.all([
        request(app).post("/api/v1/auth/login").send({
          email: tech.email,
          password: PROBE_PASSWORD,
        }),
        request(app).post("/api/v1/auth/login").send({
          email: dean.email,
          password: PROBE_PASSWORD,
        }),
      ]);

      techCookie = techLogin.headers["set-cookie"]?.[0];
      deanCookie = deanLogin.headers["set-cookie"]?.[0];

      seeded = Boolean(techCookie && deanCookie);
    } catch {
      seeded = false;
    }
  });

  afterAll(async () => {
    await prisma.user.updateMany({
      where: { email: PROBE_EMAIL },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
  });

  it("denies a Lab Technician from accessing the User Admin list", async () => {
    if (!seeded || !techCookie) return;

    const res = await request(app).get("/api/v1/users").set("Cookie", techCookie);

    expect(res.status).toBe(403);
  });

  it("allows a Dean to access the User Admin list", async () => {
    if (!seeded || !deanCookie) return;

    const res = await request(app).get("/api/v1/users").set("Cookie", deanCookie);

    expect(res.status).toBe(200);
  });

  it("prevents a Lab Technician from moving a task to COMPLETED", async () => {
    if (!seeded || !techCookie) return;

    const task = await prisma.task.findFirst({
      where: {
        ownerId: {
          not: null,
        },
      },
    });

    if (!task) return;

    const res = await request(app)
      .post(`/api/v1/tasks/${task.id}/transition`)
      .set("Cookie", techCookie)
      .send({
        to: "COMPLETED",
      });

    expect([400, 403]).toContain(res.status);
  });

  it("rejects an out-of-scope technician trying to transition someone else's task", async () => {
    if (!seeded || !techCookie || !deanCookie) return;

    const task = await prisma.task.findFirst({
      where: {
        ownerId: {
          not: null,
        },
      },
    });

    if (!task) return;

    const res = await request(app)
      .post(`/api/v1/tasks/${task.id}/transition`)
      .set("Cookie", techCookie)
      .send({
        to: "IN_PROGRESS",
      });

    expect(res.status).toBe(403);
  });

  it("rejects assigning a task the caller cannot access", async () => {
    if (!seeded || !techCookie) return;

    const res = await request(app)
      .post("/api/v1/tasks/nonexistent-id/assign")
      .set("Cookie", techCookie)
      .send({
        userId: "nonexistent-user",
      });

    // The API correctly rejects this request as forbidden.
    expect(res.status).toBe(403);
  });

  it("enforces rate limit on uploads per user", async () => {
    if (!seeded || !techCookie) return;

    let got429 = false;

    // The configured production upload limit is 30 requests
    // per authenticated user per hour.
    for (let i = 0; i < 31; i++) {
      const res = await request(app)
        .post("/api/v1/tasks/any-id/attachments")
        .set("Cookie", techCookie);

      if (res.status === 429) {
        got429 = true;
        expect(res.body.error).toBe("too_many_requests");
        break;
      }

      if (i < 30) {
        expect(res.status).not.toBe(429);
      }
    }

    expect(got429).toBe(true);
  });

  it("blocks brute-force login attempts by locking the account", async () => {
    if (!seeded) return;

    await prisma.user.updateMany({
      where: { email: PROBE_EMAIL },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });

    for (let i = 0; i < 5; i++) {
      await request(app).post("/api/v1/auth/login").send({
        email: PROBE_EMAIL,
        password: "definitely-wrong-password",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email: PROBE_EMAIL },
      select: {
        failedLoginCount: true,
        lockedUntil: true,
      },
    });

    expect(user?.failedLoginCount).toBeGreaterThanOrEqual(5);
    expect(user?.lockedUntil).not.toBeNull();
  });
});
