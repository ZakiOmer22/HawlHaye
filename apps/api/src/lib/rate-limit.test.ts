import { describe, it, expect, vi } from "vitest";
import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { makeLimiter } from "./rate-limit";

// errors.ts pulls in the generated Prisma client; the limiter only needs HttpError.
vi.mock("../middleware/errors", () => ({
  HttpError: class HttpError extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));
import { scanHeaders } from "./scan-token";

async function hit(port: number, headers: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const r = http.request({ port, host: "127.0.0.1", path: "/", headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    r.on("error", reject);
    r.end();
  });
}

describe("rate limiter and the built-in security scan", () => {
  it("limits normal callers but never counts scan requests (so the scan cannot lock anyone out)", async () => {
    const app = express();
    app.use(makeLimiter({ windowMs: 60_000, max: 2, message: "slow down" }));
    app.get("/", (_req, res) => res.json({ ok: true }));
    app.use(
      (
        err: { status?: number },
        _req: express.Request,
        res: express.Response,
        _n: express.NextFunction,
      ) => {
        res.status(err.status ?? 500).end();
      },
    );
    const server = http.createServer(app).listen(0);
    const port = (server.address() as AddressInfo).port;
    try {
      for (let i = 0; i < 10; i++) expect(await hit(port, scanHeaders())).toBe(200);
      expect(await hit(port)).toBe(200);
      expect(await hit(port)).toBe(200);
      expect(await hit(port)).toBe(429);
      expect(await hit(port, { "x-hawl-scan": "guess" })).toBe(429);
    } finally {
      server.close();
    }
  });
});
