import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  session: {
    findUnique: vi.fn(),
  },
}));

const settingsState = vi.hoisted(() => ({
  maintenanceMode: true,
}));

vi.mock("../lib/prisma", () => ({
  prisma: prismaMock,
}));

vi.mock("./settings", () => ({
  getSystemSettings: async () => ({
    maintenanceMode: settingsState.maintenanceMode,
  }),
}));

vi.mock("../generated/prisma/client", () => ({
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {},
  },
}));

vi.mock("../lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

import { checkMaintenance } from "./maintenance";
import { errorHandler } from "./errors";
import { SESSION_COOKIE } from "../lib/cookies";

function app() {
  const application = express();

  application.use(cookieParser());
  application.use(checkMaintenance);

  application.get("/api/v1/tasks", (_req, res) => {
    res.json({ data: "WORK" });
  });

  application.get("/api/v1/auth/me", (_req, res) => {
    res.json({ data: "ME" });
  });

  application.use(errorHandler);

  return application;
}

const future = () => new Date(Date.now() + 3600_000);
const past = () => new Date(Date.now() - 3600_000);
const cookie = `${SESSION_COOKIE}=tok`;

beforeEach(() => {
  settingsState.maintenanceMode = true;
  prismaMock.session.findUnique.mockReset();
});

describe("maintenance mode", () => {
  it("blocks requests without a session with 503", async () => {
    const res = await request(app()).get("/api/v1/tasks");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: "maintenance_mode",
      message: "System under maintenance",
    });
  });

  it("lets a live administrator, dean or deputy through", async () => {
    for (const role of ["ADMINISTRATOR", "DEAN", "DEPUTY"]) {
      prismaMock.session.findUnique.mockResolvedValue({
        revokedAt: null,
        expiresAt: future(),
        user: {
          role,
          active: true,
        },
      });

      const res = await request(app()).get("/api/v1/tasks").set("Cookie", cookie);

      expect(res.status, role).toBe(200);
    }
  });

  it("does not let a revoked administrator session bypass maintenance", async () => {
    prismaMock.session.findUnique.mockResolvedValue({
      revokedAt: new Date(),
      expiresAt: future(),
      user: {
        role: "ADMINISTRATOR",
        active: true,
      },
    });

    const res = await request(app()).get("/api/v1/tasks").set("Cookie", cookie);

    expect(res.status).toBe(503);
  });

  it("does not let an expired administrator session bypass maintenance", async () => {
    prismaMock.session.findUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: past(),
      user: {
        role: "ADMINISTRATOR",
        active: true,
      },
    });

    const res = await request(app()).get("/api/v1/tasks").set("Cookie", cookie);

    expect(res.status).toBe(503);
  });

  it("does not let a deactivated administrator bypass maintenance", async () => {
    prismaMock.session.findUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: future(),
      user: {
        role: "ADMINISTRATOR",
        active: false,
      },
    });

    const res = await request(app()).get("/api/v1/tasks").set("Cookie", cookie);

    expect(res.status).toBe(503);
  });

  it("does not let other roles bypass maintenance", async () => {
    prismaMock.session.findUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: future(),
      user: {
        role: "LAB_TECHNICIAN",
        active: true,
      },
    });

    const res = await request(app()).get("/api/v1/tasks").set("Cookie", cookie);

    expect(res.status).toBe(503);
  });

  it("still lets authentication routes through during maintenance", async () => {
    const res = await request(app()).get("/api/v1/auth/me");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: "ME" });
  });

  it("does nothing when maintenance mode is disabled", async () => {
    settingsState.maintenanceMode = false;

    const res = await request(app()).get("/api/v1/tasks");

    expect(res.status).toBe(200);
    expect(prismaMock.session.findUnique).not.toHaveBeenCalled();
  });
});
