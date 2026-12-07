import { env } from "../config/env";
import { scanHeaders } from "./scan-token";
import { prisma } from "./prisma";
import { verifyAuditChain } from "./audit";
import { verifyPassword } from "./password";
import { listBackups } from "./backup";
import type { ScanResult, ScanStatus } from "./security-report";

export const SCAN_AREAS = [
  { id: "headers", label: "Security headers & information leaks" },
  { id: "exposure", label: "Exposed files & paths" },
  { id: "authz", label: "Authentication required (401)" },
  { id: "cors", label: "CORS & CSRF" },
  { id: "injection", label: "Injection & hostile input" },
  { id: "caching", label: "Caching of API responses" },
  { id: "system", label: "Server settings, accounts & backups" },
] as const;

type Help = { why: string; fix: string };

/** Plain-language explanations shown next to anything that is not a pass. */
const HELP: { test: RegExp; help: Help }[] = [
  {
    test: /unsafe-eval/,
    help: {
      why: "The page is allowed to run dynamically generated code, which makes some attacks easier.",
      fix: "Normal while developing. In production, remove 'unsafe-eval' from the Content-Security-Policy.",
    },
  },
  {
    test: /HSTS/,
    help: {
      why: "Tells browsers to always use the secure (https) version of the site.",
      fix: "Serve the site over https. The header is added automatically in production.",
    },
  },
  {
    test: /^(Web|API) /,
    help: {
      why: "A protective browser setting is missing or a private file may be reachable.",
      fix: "Add the missing header in apps/web/next.config.mjs, or block the path on the server.",
    },
  },
  {
    test: /Cache-Control/,
    help: {
      why: "Private information could be stored by browsers or shared proxies.",
      fix: "Send Cache-Control: no-store on API responses.",
    },
  },
  {
    test: /without a session/,
    help: {
      why: "Someone who is not logged in can reach this page or action.",
      fix: "Make sure the route is protected with requireAuth.",
    },
  },
  {
    test: /CORS|CSRF|Origin|preflight/,
    help: {
      why: "Another website might be able to act on behalf of a logged-in user.",
      fix: "Check ALLOWED_ORIGINS and the CSRF protection middleware.",
    },
  },
  {
    test: /injection|JSON|payload|NoSQL|Prototype|password|Null byte|CRLF|Oversized|404/i,
    help: {
      why: "The server reacted badly to hostile input, which could be abused.",
      fix: "Check that the endpoint validates its input (Zod) and returns a clean error.",
    },
  },
];
const helpFor = (name: string): Help | undefined => HELP.find((h) => h.test.test(name))?.help;

export const AREA_IDS: string[] = SCAN_AREAS.map((a) => a.id);

type Res = { ok: boolean; status: number; headers: Headers; text: string; ms: number };

// Requests to our own API carry the in-memory scan token so they are not counted by the rate limiters.
function withScanHeader(url: string, headers?: RequestInit["headers"]): RequestInit["headers"] {
  if (!url.startsWith(`http://127.0.0.1:${env.PORT}`)) return headers;
  return { ...(headers as Record<string, string> | undefined), ...scanHeaders() };
}

async function req(url: string, init: RequestInit = {}): Promise<Res> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      ...init,
      headers: withScanHeader(url, init.headers),
    });
    const text = await res.text().catch(() => "");
    return {
      ok: true,
      status: res.status,
      headers: res.headers,
      text: text.slice(0, 5000),
      ms: Date.now() - t0,
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      headers: new Headers(),
      text: String((e as Error).message),
      ms: Date.now() - t0,
    };
  }
}

const leaks = (t: string) =>
  /(\bat \S+ \(|node_modules|prisma:|PrismaClient|\/home\/|C:\\\\|ECONN)/i.test(t);

/**
 * Non-destructive self-check of THIS deployment. Targets are fixed (the API on loopback and the
 * configured WEB_ORIGIN): there is no user-supplied URL, so it cannot be used for SSRF.
 */
export async function runSelfScan(
  areas: Set<string>,
  log: (line: string) => void,
): Promise<ScanResult[]> {
  const API = `http://127.0.0.1:${env.PORT}`;
  const WEB = env.WEB_ORIGIN.replace(/\/$/, "");
  const results: ScanResult[] = [];
  const add = (area: string, name: string, status: ScanStatus, detail = "", help?: Help) => {
    const h = status === "PASS" || status === "SKIP" ? undefined : (help ?? helpFor(name));
    results.push({ area, name, status, detail, ...(h ?? {}) });
    log(`[${status}] ${name}${detail ? " - " + detail : ""}`);
  };
  const jsonHeaders = { "Content-Type": "application/json", Origin: WEB };
  const post = (p: string, body: string) =>
    req(API + p, { method: "POST", headers: jsonHeaders, body });

  log(`Target API ${API} / web ${WEB}`);
  const apiUp = await req(API + "/health");
  if (!apiUp.ok) {
    add("headers", "API reachable", "FAIL", apiUp.text);
    return results;
  }

  if (areas.has("headers")) {
    log("== Security headers & information leaks");
    add("headers", "API hides X-Powered-By", apiUp.headers.get("x-powered-by") ? "FAIL" : "PASS");
    add(
      "headers",
      "API X-Content-Type-Options: nosniff",
      apiUp.headers.get("x-content-type-options") === "nosniff" ? "PASS" : "FAIL",
    );
    const web = await req(WEB + "/login");
    if (web.ok) {
      for (const [k, label] of [
        ["content-security-policy", "CSP"],
        ["x-frame-options", "X-Frame-Options"],
        ["x-content-type-options", "nosniff"],
        ["referrer-policy", "Referrer-Policy"],
        ["permissions-policy", "Permissions-Policy"],
      ] as const)
        add("headers", `Web ${label}`, web.headers.get(k) ? "PASS" : "FAIL");
      const csp = web.headers.get("content-security-policy") ?? "";
      add(
        "headers",
        "CSP has no unsafe-eval",
        /unsafe-eval/.test(csp) ? (env.NODE_ENV === "production" ? "FAIL" : "WARN") : "PASS",
      );
      add(
        "headers",
        "Web HSTS",
        web.headers.get("strict-transport-security")
          ? "PASS"
          : env.NODE_ENV === "production"
            ? "WARN"
            : "INFO",
        web.headers.get("strict-transport-security") ? "" : "sent in production only",
      );
    } else add("headers", "Web reachable", "WARN", web.text);
    const srv = apiUp.headers.get("server") ?? "";
    add(
      "headers",
      "API does not reveal its software version",
      /\d/.test(srv) ? "WARN" : "PASS",
      srv || "no Server header",
      {
        why: "Revealing the exact software version helps attackers pick known exploits.",
        fix: "Remove or genericise the Server header in your proxy.",
      },
    );
    const trace = await req(API + "/", { method: "TRACE" });
    add(
      "headers",
      "HTTP TRACE is refused",
      trace.status === 200 ? "FAIL" : "PASS",
      `HTTP ${trace.status}`,
      {
        why: "TRACE can be abused to read request headers.",
        fix: "Disable the TRACE method in the server or proxy.",
      },
    );
    const nf = await req(API + "/api/v1/does-not-exist-" + Date.now());
    add(
      "headers",
      "404 does not leak internals",
      leaks(nf.text) ? "FAIL" : "PASS",
      `HTTP ${nf.status}`,
    );
    const bad = await post("/api/v1/auth/login", "{bad json");
    add(
      "headers",
      "Malformed JSON handled cleanly",
      bad.status >= 400 && bad.status < 500 && !leaks(bad.text) ? "PASS" : "FAIL",
      `HTTP ${bad.status}`,
    );
    const big = await post("/api/v1/auth/login", JSON.stringify({ email: "a".repeat(3_000_000) }));
    add(
      "headers",
      "Oversized body rejected",
      big.status >= 400 && big.status < 500 ? "PASS" : "FAIL",
      `HTTP ${big.status}`,
    );
  }

  if (areas.has("exposure")) {
    log("== Exposed files & paths");
    for (const p of [
      "/.env",
      "/.git/config",
      "/package.json",
      "/docs",
      "/swagger.json",
      "/uploads/../.env",
      "/uploads/%2e%2e/%2e%2e/.env",
      "/uploads/..%2f..%2f.env",
      "/uploads/",
    ]) {
      const r = await req(API + p);
      const exposed = r.status === 200 && /DATABASE_URL|SECRET|"name"\s*:|\[core\]/.test(r.text);
      if (r.ok) add("exposure", `API ${p}`, exposed ? "FAIL" : "PASS", `HTTP ${r.status}`);
    }
    if (env.NODE_ENV === "production") {
      const docs = await req(API + "/api/docs");
      add(
        "exposure",
        "API docs hidden in production",
        docs.status === 200 ? "FAIL" : "PASS",
        `HTTP ${docs.status}`,
      );
    }
  }

  if (areas.has("authz")) {
    log("== Authentication required");
    for (const p of [
      "/users",
      "/tasks",
      "/tasks/board",
      "/audit",
      "/audit/verify",
      "/reports/summary",
      "/tickets",
      "/offices",
      "/categories",
      "/search?q=test",
      "/admin/settings",
      "/admin/system/health",
      "/admin/security/scans",
      "/notifications",
      "/daily-reports",
      "/auth/me",
    ]) {
      const r = await req(API + "/api/v1" + p, { headers: { Origin: WEB } });
      add(
        "authz",
        `GET /api/v1${p} without a session`,
        r.status === 401 ? "PASS" : r.status === 404 ? "INFO" : "FAIL",
        `HTTP ${r.status}`,
      );
    }
    for (const m of ["PUT", "PATCH", "DELETE"]) {
      const r = await req(API + "/api/v1/tasks", {
        method: m,
        headers: jsonHeaders,
        body: m === "DELETE" ? undefined : "{}",
      });
      add(
        "authz",
        `${m} /api/v1/tasks without a session`,
        [401, 403, 404, 405].includes(r.status) ? "PASS" : "FAIL",
        `HTTP ${r.status}`,
      );
    }
  }

  if (areas.has("cors")) {
    log("== CORS & CSRF");
    const c = await req(API + "/api/v1/auth/me", { headers: { Origin: "https://evil.example" } });
    const acao = c.headers.get("access-control-allow-origin");
    add(
      "cors",
      "Foreign origin is not allowed (CORS)",
      acao && acao !== WEB ? "FAIL" : "PASS",
      acao ?? "no ACAO header",
    );
    const pre = await req(API + "/api/v1/tasks", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
    });
    add(
      "cors",
      "Foreign preflight refused",
      pre.headers.get("access-control-allow-origin") === "https://evil.example" ? "FAIL" : "PASS",
    );
    const cs = await req(API + "/api/v1/tasks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        Cookie: "hawl_session=x",
      },
      body: "{}",
    });
    add(
      "cors",
      "Cross-origin POST with a cookie is blocked",
      [401, 403].includes(cs.status) ? "PASS" : "FAIL",
      `HTTP ${cs.status}`,
    );
    const cn = await req(API + "/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "null", Cookie: "hawl_session=x" },
      body: "{}",
    });
    add(
      "cors",
      "Origin: null with a cookie is blocked",
      [401, 403].includes(cn.status) ? "PASS" : "FAIL",
      `HTTP ${cn.status}`,
    );
    const nt = await req(API + "/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "hawl_session=x" },
      body: "{}",
    });
    add(
      "cors",
      "POST with a cookie but no CSRF token is blocked",
      [401, 403].includes(nt.status) ? "PASS" : "FAIL",
      `HTTP ${nt.status}`,
    );
  }

  if (areas.has("injection")) {
    log("== Injection & hostile input (login endpoint)");
    const deep = "[".repeat(5000) + "]".repeat(5000);
    for (const [name, body] of [
      ["SQL injection in email", JSON.stringify({ email: "' OR 1=1--", password: "x" })],
      ["SQL injection in password", JSON.stringify({ email: "a@b.co", password: "' OR '1'='1" })],
      ["NoSQL-style object", JSON.stringify({ email: { $ne: null }, password: { $ne: null } })],
      ["Prototype pollution", '{"email":"a@b.co","password":"x","__proto__":{"admin":true}}'],
      [
        "XSS payload in email",
        JSON.stringify({ email: "<script>alert(1)</script>@x.co", password: "x" }),
      ],
      ["Very long password", JSON.stringify({ email: "a@b.co", password: "A".repeat(5000) })],
      ["Null byte in email", JSON.stringify({ email: "a@b.co\u0000x", password: "x" })],
      [
        "Header injection (CRLF) in email",
        JSON.stringify({ email: "a@b.co\r\nX-Injected: 1", password: "x" }),
      ],
      ["Deeply nested JSON", deep],
    ] as const) {
      const r = await post("/api/v1/auth/login", body);
      add(
        "injection",
        name,
        r.status >= 400 && r.status < 500 && !leaks(r.text) && !r.headers.get("x-injected")
          ? "PASS"
          : "FAIL",
        `HTTP ${r.status}`,
      );
    }
    const refl = await req(API + "/%3Cscript%3Ealert(1)%3C/script%3E");
    add(
      "injection",
      "404 path does not reflect markup",
      /<script>alert/i.test(refl.text) ? "FAIL" : "PASS",
    );
  }

  if (areas.has("caching")) {
    log("== Caching of API responses");
    for (const p of ["/health", "/api/v1/auth/me", "/does-not-exist"]) {
      const r = await req(API + p);
      const cc = (r.headers.get("cache-control") ?? "").toLowerCase();
      add(
        "caching",
        `Cache-Control on ${p}`,
        /no-store|private/.test(cc) ? "PASS" : "WARN",
        cc || "no Cache-Control header",
      );
    }
  }

  if (areas.has("system")) {
    log("== Server settings, accounts & backups");
    const prod = env.NODE_ENV === "production";
    add(
      "system",
      "Running in production mode",
      prod ? "PASS" : "INFO",
      prod ? "" : "development mode (fine on your own computer)",
      {
        why: "Development mode shows more detail and is less strict.",
        fix: "Set NODE_ENV=production on the real server.",
      },
    );
    add(
      "system",
      "The three secret keys are all different",
      new Set([env.SESSION_SECRET, env.CSRF_SECRET, env.AUDIT_CHAIN_SECRET]).size === 3
        ? "PASS"
        : "FAIL",
      "",
      {
        why: "If one key leaks and they are reused, all three protections fail together.",
        fix: "Generate a separate random value for SESSION_SECRET, CSRF_SECRET and AUDIT_CHAIN_SECRET.",
      },
    );
    add(
      "system",
      "The website address uses https",
      env.WEB_ORIGIN.startsWith("https://") ? "PASS" : prod ? "FAIL" : "INFO",
      env.WEB_ORIGIN.startsWith("https://") ? "" : "http (fine for local use)",
      {
        why: "Without https, passwords and sessions can be read on the network.",
        fix: "Put the site behind https and set WEB_ORIGIN to the https address.",
      },
    );
    try {
      const a = await verifyAuditChain();
      add(
        "system",
        "The audit trail has not been tampered with",
        a.ok ? "PASS" : "FAIL",
        a.ok ? `${a.checked} entries checked` : `broken at entry ${a.brokenAt ?? "?"}`,
        {
          why: "The activity log is chained so any edit or deletion is detected. A break means it was altered.",
          fix: "Treat as an incident: see docs/incident-response.md.",
        },
      );
    } catch (e) {
      add("system", "The audit trail has not been tampered with", "WARN", (e as Error).message);
    }
    try {
      const leaders = await prisma.user.findMany({
        where: { role: { in: ["ADMINISTRATOR", "DEAN", "DEPUTY"] }, passwordHash: { not: null } },
        select: { passwordHash: true },
        take: 20,
      });
      let weak = 0;
      for (const u of leaders) {
        if (u.passwordHash && (await verifyPassword(u.passwordHash, "12345678"))) weak++;
      }
      add(
        "system",
        "No leadership account uses the demo password",
        weak ? (prod ? "FAIL" : "WARN") : "PASS",
        weak ? `${weak} account(s) still use the demo password` : "",
        {
          why: "Demo accounts are known to everyone. This is fine for testing, never for real use.",
          fix: "Change these passwords (or delete the demo accounts) before going live.",
        },
      );
      const no2fa = await prisma.user.count({
        where: { role: { in: ["ADMINISTRATOR", "DEAN"] }, twoFactorEnabled: false },
      });
      add(
        "system",
        "Administrators and the Dean use two-step login",
        no2fa ? "WARN" : "PASS",
        no2fa ? `${no2fa} account(s) without two-step login` : "",
        {
          why: "A stolen password alone should not be enough to reach the most powerful accounts.",
          fix: "Ask them to turn on two-step login in their profile.",
        },
      );
    } catch (e) {
      add("system", "Account checks", "WARN", (e as Error).message);
    }
    try {
      const b = listBackups();
      add(
        "system",
        "A recent database backup exists",
        b.status === "ok" ? "PASS" : "WARN",
        b.ageHours === null ? "no backup yet" : `${b.ageHours} hours old`,
        {
          why: "Without a recent backup, a failure or attack could lose data permanently.",
          fix: "Open Admin → Backups and press Back up now, or check the nightly job.",
        },
      );
      add(
        "system",
        "Backups are encrypted",
        b.encryptionConfigured ? "PASS" : "WARN",
        b.encryptionConfigured ? "" : "BACKUP_ENCRYPTION_KEY is not set",
        {
          why: "An unencrypted backup file exposes all data if it is copied or stolen.",
          fix: "Set BACKUP_ENCRYPTION_KEY (64 hex characters) and keep a copy somewhere safe.",
        },
      );
    } catch (e) {
      add("system", "Backups", "WARN", (e as Error).message);
    }
  }

  log("Done.");
  return results;
}
