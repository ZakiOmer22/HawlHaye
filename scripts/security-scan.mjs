#!/usr/bin/env node
// One-click security tester for HAWLHAYE (LOCAL / STAGING ONLY - never run against production).
//   node scripts/security-scan.mjs                run everything
//   node scripts/security-scan.mjs --skip-zap     skip the Docker scanners (quick checks only)
//   node scripts/security-scan.mjs --skip-bruteforce   do not trip the login rate limiter
//   node scripts/security-scan.mjs --attack       add the attack simulation + ZAP active scan (slow)
//   node scripts/security-scan.mjs --skip-code    skip Semgrep + OSV
// Env for attack tests: TEST_EMAIL/TEST_PASSWORD (user A), TEST_EMAIL2/TEST_PASSWORD2 (user B, other office/role)
// Optional env: WEB_URL, API_URL, TEST_EMAIL, TEST_PASSWORD (a throwaway account), KNOWN_EMAIL
// Output: ./security-report/summary.md  (upload this one file), results.json, zap-*.html/json, nuclei.jsonl
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import zlib from "node:zlib";

for (const f of [".env", "apps/api/.env"]) {
  try {
    for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = line.match(
        /^\s*(TEST_EMAIL2?|TEST_PASSWORD2?|KNOWN_EMAIL|WEB_URL|API_URL)\s*=\s*(.*?)\s*$/,
      );
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  } catch {}
}
const runLog = [];
const _origLog = console.log;
console.log = (...a) => {
  runLog.push(...a.join(" ").split("\n"));
  _origLog(...a);
};
const WEB = (process.env.WEB_URL || "http://localhost:3000").replace(/\/$/, "");
const API = (process.env.API_URL || "http://localhost:4000").replace(/\/$/, "");
const args = new Set(process.argv.slice(2));
const OUT = path.resolve("security-report");
fs.mkdirSync(OUT, { recursive: true });

if (
  /^https?:\/\/(?!localhost|127\.0\.0\.1|host\.docker\.internal)/i.test(WEB + API) &&
  !args.has("--i-own-this")
) {
  console.log(
    "Refusing: target is not localhost. If this is YOUR staging server add --i-own-this. Never scan production or other people's sites.",
  );
  process.exit(2);
}

const results = []; // {area, name, status: PASS|FAIL|WARN|INFO|SKIP, detail}
const add = (area, name, status, detail = "") => {
  results.push({ area, name, status, detail });
  const icon = { PASS: "✔", FAIL: "✖", WARN: "!", INFO: "i", SKIP: "-" }[status];
  console.log(`  ${icon} [${status}] ${name}${detail ? " - " + detail : ""}`);
};

async function req(url, opts = {}) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      ...opts,
    });
    const text = await res.text().catch(() => "");
    return { ok: true, status: res.status, headers: res.headers, text, ms: Date.now() - t0 };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      headers: new Headers(),
      text: String(e.cause?.code || e.message),
      ms: Date.now() - t0,
    };
  }
}
const json = { "Content-Type": "application/json", Origin: WEB };
const post = (p, body, headers = json) =>
  req(API + p, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const leaks = (t) =>
  /(\bat \S+ \(|node_modules|prisma:|stack|\/home\/|C:\\\\|ECONN|PrismaClient)/i.test(t);

console.log(`\nHAWLHAYE security scan\n  web: ${WEB}\n  api: ${API}\n`);

// ── 0. Reachability ───────────────────────────────────────────────────────────
console.log("Reachability");
const webUp = await req(WEB + "/login");
const apiUp = await req(API + "/health");
add(
  "setup",
  "Web reachable",
  webUp.ok ? "PASS" : "FAIL",
  webUp.ok ? `HTTP ${webUp.status}` : webUp.text,
);
add(
  "setup",
  "API reachable",
  apiUp.ok ? "PASS" : "FAIL",
  apiUp.ok ? `HTTP ${apiUp.status}` : apiUp.text,
);

if (apiUp.ok) {
  // ── 1. Headers / info leaks ─────────────────────────────────────────────────
  console.log("\nHeaders and information leaks");
  const h = apiUp.headers;
  add(
    "headers",
    "API hides X-Powered-By",
    h.get("x-powered-by") ? "FAIL" : "PASS",
    h.get("x-powered-by") || "",
  );
  add("headers", "API nosniff", h.get("x-content-type-options") === "nosniff" ? "PASS" : "FAIL");
  if (webUp.ok) {
    const w = webUp.headers;
    for (const [k, label] of [
      ["content-security-policy", "CSP"],
      ["x-frame-options", "X-Frame-Options"],
      ["x-content-type-options", "nosniff"],
      ["referrer-policy", "Referrer-Policy"],
      ["permissions-policy", "Permissions-Policy"],
    ])
      add("headers", `Web ${label}`, w.get(k) ? "PASS" : "FAIL");
    const csp = w.get("content-security-policy") || "";
    add(
      "headers",
      "CSP has no unsafe-eval",
      /unsafe-eval/.test(csp) ? "WARN" : "PASS",
      /unsafe-eval/.test(csp) ? "ok in dev, must be absent in production" : "",
    );
    add(
      "headers",
      "Web HSTS",
      w.get("strict-transport-security") ? "PASS" : "INFO",
      w.get("strict-transport-security") ? "" : "only sent in production",
    );
  }
  const notFound = await req(API + "/api/v1/does-not-exist-" + Date.now());
  add(
    "headers",
    "404 does not leak internals",
    leaks(notFound.text) ? "FAIL" : "PASS",
    `HTTP ${notFound.status}`,
  );
  const bad = await post("/api/v1/auth/login", "{bad json");
  add(
    "headers",
    "Malformed JSON handled (4xx, no stack)",
    bad.status >= 400 && bad.status < 500 && !leaks(bad.text) ? "PASS" : "FAIL",
    `HTTP ${bad.status}`,
  );
  const big = await post("/api/v1/auth/login", JSON.stringify({ email: "a".repeat(3_000_000) }));
  add(
    "headers",
    "Oversized body rejected (413/4xx)",
    big.status >= 400 && big.status < 500 ? "PASS" : "FAIL",
    `HTTP ${big.status}`,
  );

  // ── 2. Exposed files / docs ─────────────────────────────────────────────────
  console.log("\nExposed paths");
  for (const p of [
    "/.env",
    "/.git/config",
    "/package.json",
    "/api/v1/docs",
    "/docs",
    "/swagger.json",
    "/uploads/../.env",
    "/uploads/%2e%2e/%2e%2e/.env",
    "/uploads/..%2f..%2f.env",
    "/uploads/",
  ]) {
    for (const [base, name] of [
      [API, "API"],
      [WEB, "Web"],
    ]) {
      const r = await req(base + p);
      const exposed =
        r.status === 200 && !/<html/i.test(r.text.slice(0, 300))
          ? true
          : r.status === 200 && /DATABASE_URL|SECRET|"name"\s*:/.test(r.text);
      if (r.ok) add("exposure", `${name} ${p}`, exposed ? "FAIL" : "PASS", `HTTP ${r.status}`);
    }
  }

  // ── 3. Auth required everywhere ─────────────────────────────────────────────
  console.log("\nUnauthenticated access (must be 401)");
  for (const p of [
    "/api/v1/users",
    "/api/v1/tasks",
    "/api/v1/tasks/board",
    "/api/v1/audit",
    "/api/v1/audit/verify",
    "/api/v1/reports/summary",
    "/api/v1/notifications",
    "/api/v1/tickets",
    "/api/v1/offices",
    "/api/v1/categories",
    "/api/v1/search?q=test",
    "/api/v1/admin/settings",
    "/api/v1/help",
    "/api/v1/auth/me",
  ]) {
    const r = await req(API + p, { headers: { Origin: WEB } });
    add(
      "authz",
      `GET ${p}`,
      r.status === 401 ? "PASS" : r.status === 404 ? "INFO" : "FAIL",
      `HTTP ${r.status}`,
    );
  }

  // ── 4. CORS + CSRF ──────────────────────────────────────────────────────────
  console.log("\nCORS and CSRF");
  const cors = await req(API + "/api/v1/auth/me", { headers: { Origin: "https://evil.example" } });
  const acao = cors.headers.get("access-control-allow-origin");
  add(
    "cors",
    "Evil origin is not allowed",
    acao && acao !== WEB ? "FAIL" : "PASS",
    acao || "no ACAO header",
  );
  const pre = await req(API + "/api/v1/tasks", {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
  });
  add(
    "cors",
    "Evil preflight refused",
    pre.headers.get("access-control-allow-origin") === "https://evil.example" ? "FAIL" : "PASS",
  );
  const csrf = await post(
    "/api/v1/tasks",
    { title: "csrf test" },
    {
      "Content-Type": "application/json",
      Origin: "https://evil.example",
      Cookie: "hawl_session=x; csrf=y",
      "X-CSRF-Token": "y",
    },
  );
  add(
    "csrf",
    "Cross-origin POST with cookies is blocked",
    [401, 403].includes(csrf.status) ? "PASS" : "FAIL",
    `HTTP ${csrf.status}`,
  );
  const csrf2 = await post(
    "/api/v1/tasks",
    { title: "csrf test" },
    { "Content-Type": "application/json", Cookie: "hawl_session=x" },
  );
  add(
    "csrf",
    "POST with session cookie and no token is blocked",
    [401, 403].includes(csrf2.status) ? "PASS" : "FAIL",
    `HTTP ${csrf2.status}`,
  );

  // ── 5. Injection ────────────────────────────────────────────────────────────
  console.log("\nInjection payloads (login)");
  for (const [name, body] of [
    ["SQLi in email", { email: "' OR 1=1--", password: "x" }],
    ["SQLi in password", { email: "a@b.co", password: "' OR '1'='1" }],
    ["NoSQL-style object", { email: { $ne: null }, password: { $ne: null } }],
    [
      "Prototype pollution",
      JSON.parse('{"email":"a@b.co","password":"x","__proto__":{"admin":true}}'),
    ],
    ["XSS in email", { email: "<script>alert(1)</script>@x.co", password: "x" }],
    ["Very long password", { email: "a@b.co", password: "A".repeat(5000) }],
  ]) {
    const r = await post("/api/v1/auth/login", body);
    add(
      "injection",
      name,
      r.status >= 400 && r.status < 500 && !leaks(r.text) ? "PASS" : "FAIL",
      `HTTP ${r.status}`,
    );
  }

  // ── 6. Brute force / rate limits / enumeration ──────────────────────────────
  console.log("\nRate limits and enumeration");
  if (args.has("--skip-bruteforce")) {
    add("ratelimit", "Login + forgot-password limits", "SKIP", "--skip-bruteforce");
  } else {
    const probe = `scan-${Date.now()}@example.test`;
    let first429 = 0;
    for (let i = 1; i <= 25 && !first429; i++) {
      const r = await post("/api/v1/auth/login", { email: probe, password: "WrongPassword!1" });
      if (r.status === 429) first429 = i;
    }
    add(
      "ratelimit",
      "Login brute force hits 429",
      first429 ? "PASS" : "WARN",
      first429
        ? `429 after ${first429} tries`
        : "no 429 in 25 tries (NODE_ENV=test disables limiters)",
    );
    const fe = `fp-${Date.now()}@example.test`;
    let fp429 = 0;
    for (let i = 1; i <= 6 && !fp429; i++)
      if ((await post("/api/v1/auth/forgot-password", { email: fe })).status === 429) fp429 = i;
    add(
      "ratelimit",
      "Forgot-password limited per email/IP",
      fp429 && fp429 <= 4 ? "PASS" : "WARN",
      fp429 ? `429 on try ${fp429}` : "no 429 in 6 tries",
    );
    if (process.env.KNOWN_EMAIL) {
      const a = await post("/api/v1/auth/login", {
        email: process.env.KNOWN_EMAIL,
        password: "WrongPassword!9x",
      });
      const b = await post("/api/v1/auth/login", {
        email: `nobody-${Date.now()}@example.test`,
        password: "WrongPassword!9x",
      });
      const same =
        a.status === b.status &&
        JSON.parse(a.text || "{}").message === JSON.parse(b.text || "{}").message;
      add(
        "enumeration",
        "Login: real vs unknown email look identical",
        same ? "PASS" : "FAIL",
        `${a.status} vs ${b.status}, ${a.ms}ms vs ${b.ms}ms`,
      );
    } else
      add(
        "enumeration",
        "Login enumeration",
        "SKIP",
        "set KNOWN_EMAIL=<a real throwaway user's email> to test",
      );
  }

  // ── 7. Authenticated checks (optional, needs a throwaway account) ───────────
  console.log("\nAuthenticated checks");
  if (process.env.TEST_EMAIL && process.env.TEST_PASSWORD) {
    const login = await post("/api/v1/auth/login", {
      email: process.env.TEST_EMAIL,
      password: process.env.TEST_PASSWORD,
    });
    const cookies = login.headers.getSetCookie?.() ?? [];
    if (login.status !== 200 || !cookies.length)
      add(
        "auth",
        "Test login",
        "FAIL",
        `HTTP ${login.status} (2FA on this account? use one without)`,
      );
    else {
      const sess = cookies.find((c) => /session|sid/i.test(c)) || cookies[0];
      add("auth", "Session cookie HttpOnly", /httponly/i.test(sess) ? "PASS" : "FAIL");
      add(
        "auth",
        "Session cookie SameSite set",
        /samesite=/i.test(sess) ? "PASS" : "FAIL",
        (sess.match(/samesite=\w+/i) || [""])[0],
      );
      add(
        "auth",
        "Session cookie Secure",
        /;\s*secure/i.test(sess) ? "PASS" : "INFO",
        "must be Secure in production",
      );
      const cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
      const me = await req(API + "/api/v1/auth/me", {
        headers: { Cookie: cookieHeader, Origin: WEB },
      });
      add(
        "auth",
        "/auth/me leaks no secrets",
        /passwordHash|twoFactorSecret|tokenHash/i.test(me.text) ? "FAIL" : "PASS",
      );
      const users = await req(API + "/api/v1/users", {
        headers: { Cookie: cookieHeader, Origin: WEB },
      });
      add(
        "authz",
        "Low-privilege user listing /users",
        users.status === 403 || users.status === 200 ? "INFO" : "WARN",
        `HTTP ${users.status} (403 expected for a technician; 200 is fine for Dean/Admin)`,
      );
      const audit = await req(API + "/api/v1/audit", {
        headers: { Cookie: cookieHeader, Origin: WEB },
      });
      add(
        "authz",
        "/audit access for this role",
        "INFO",
        `HTTP ${audit.status} (403 expected unless Admin/Dean)`,
      );
      const fake = await req(API + "/api/v1/tasks/cl0000000000000000000000x", {
        headers: { Cookie: cookieHeader, Origin: WEB },
      });
      add(
        "authz",
        "Unknown task id gives 403/404, not 500",
        [403, 404].includes(fake.status) ? "PASS" : "FAIL",
        `HTTP ${fake.status}`,
      );
      const noCsrf = await req(API + "/api/v1/auth/logout", {
        method: "POST",
        headers: { Cookie: cookieHeader, Origin: WEB },
      });
      add(
        "csrf",
        "Logged-in POST without CSRF token is rejected",
        noCsrf.status === 403 ? "PASS" : "FAIL",
        `HTTP ${noCsrf.status}`,
      );
    }
  } else
    add(
      "auth",
      "Authenticated checks",
      "SKIP",
      "set TEST_EMAIL and TEST_PASSWORD (a throwaway account without 2FA)",
    );
}

// ── 8. Docker scanners ────────────────────────────────────────────────────────
if (!webUp.ok || !apiUp.ok) {
  console.log(
    "\nStart the web (port 3000) and API (port 4000) first, then rerun. Skipping scanners.",
  );
  add("zap", "ZAP / Nuclei", "SKIP", "target not reachable");
} else if (!args.has("--skip-zap")) {
  console.log("\nDocker scanners (ZAP + Nuclei) - the first run downloads ~1 GB");
  const docker = spawnSync("docker", ["info"], { encoding: "utf8" });
  if (docker.status !== 0) add("zap", "Docker", "SKIP", "Docker Desktop is not running");
  else {
    const toDocker = (u) => u.replace(/localhost|127\.0\.0\.1/, "host.docker.internal");
    const run = (label, dockerArgs) => {
      console.log(`  running ${label} ...`);
      const r = spawnSync(
        "docker",
        ["run", "--rm", "--add-host=host.docker.internal:host-gateway", ...dockerArgs],
        { encoding: "utf8", maxBuffer: 1 << 28 },
      );
      fs.writeFileSync(path.join(OUT, `${label}.log`), (r.stdout || "") + (r.stderr || ""));
      return r;
    };
    for (const [name, url] of [
      ["web", WEB],
      ["api", API + "/health"],
    ]) {
      const r = run(`zap-${name}`, [
        "-v",
        `${OUT}:/zap/wrk`,
        "ghcr.io/zaproxy/zaproxy:stable",
        "zap-baseline.py",
        "-t",
        toDocker(url),
        "-r",
        `zap-${name}.html`,
        "-J",
        `zap-${name}.json`,
        "-I",
      ]);
      const out = (r.stdout || "") + (r.stderr || "");
      const warn = [...out.matchAll(/^WARN-NEW: (.+?) \[\d+\]/gm)].map((m) => m[1]);
      const fail = [...out.matchAll(/^FAIL-NEW: (.+?) \[\d+\]/gm)].map((m) => m[1]);
      add(
        "zap",
        `ZAP baseline (${name})`,
        fail.length
          ? "FAIL"
          : warn.length
            ? "WARN"
            : r.status === 0 || r.status === 1 || r.status === 2
              ? "PASS"
              : "FAIL",
        `fail: ${fail.join("; ") || "none"} | warn: ${warn.join("; ") || "none"}`,
      );
    }
    run("nuclei-update", [
      "-v",
      "hawl-nuclei-templates:/root/nuclei-templates",
      "projectdiscovery/nuclei:latest",
      "-update-templates",
    ]);
    const n = run("nuclei", [
      "-v",
      `${OUT}:/out`,
      "-v",
      "hawl-nuclei-templates:/root/nuclei-templates",
      "projectdiscovery/nuclei:latest",
      "-u",
      toDocker(WEB),
      "-u",
      toDocker(API),
      "-severity",
      "low,medium,high,critical",
      "-jsonl",
      "-o",
      "/out/nuclei.jsonl",
      "-silent",
    ]);
    const lines = fs.existsSync(path.join(OUT, "nuclei.jsonl"))
      ? fs.readFileSync(path.join(OUT, "nuclei.jsonl"), "utf8").trim().split("\n").filter(Boolean)
      : [];
    const found = lines.map((l) => {
      try {
        const j = JSON.parse(l);
        return `${j.info?.severity}: ${j.info?.name} @ ${j["matched-at"]}`;
      } catch {
        return l;
      }
    });
    add(
      "nuclei",
      "Nuclei templates",
      found.some((f) => /^(high|critical)/.test(f)) ? "FAIL" : found.length ? "WARN" : "PASS",
      found.slice(0, 15).join(" | ") || "no findings",
    );
  }
} else add("zap", "ZAP / Nuclei", "SKIP", "--skip-zap");

// ── 9. Code scanners (Semgrep SAST + OSV dependency scan) ────────────────────
const dockerOk = spawnSync("docker", ["info"], { encoding: "utf8" }).status === 0;
if (!args.has("--skip-code")) {
  console.log("\nCode scanners (Semgrep + OSV-Scanner)");
  if (!dockerOk) add("code", "Semgrep / OSV", "SKIP", "Docker is not running");
  else {
    const src = process.cwd();
    console.log("  running semgrep ...");
    const sg = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${src}:/src:ro`,
        "semgrep/semgrep",
        "semgrep",
        "scan",
        "--config",
        "auto",
        "--json",
        "--metrics=off",
        "--exclude",
        "node_modules",
        "--exclude",
        ".next",
        "--exclude",
        "security-report",
        "--exclude",
        "generated",
        "--exclude",
        "*.test.ts",
        "/src",
      ],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
    fs.writeFileSync(path.join(OUT, "semgrep.json"), sg.stdout || "");
    fs.writeFileSync(path.join(OUT, "semgrep.log"), sg.stderr || "");
    try {
      const j = JSON.parse(fs.readFileSync(path.join(OUT, "semgrep.json"), "utf8"));
      const by = { ERROR: 0, WARNING: 0, INFO: 0 };
      for (const r of j.results) by[r.extra?.severity] = (by[r.extra?.severity] || 0) + 1;
      const top = j.results
        .filter((r) => r.extra?.severity !== "INFO")
        .slice(0, 8)
        .map(
          (r) => `${r.path.replace(/^\/src\//, "")}:${r.start.line} ${r.check_id.split(".").pop()}`,
        );
      add(
        "code",
        "Semgrep SAST",
        by.ERROR ? "FAIL" : by.WARNING ? "WARN" : "PASS",
        `${by.ERROR} error, ${by.WARNING} warning, ${by.INFO || 0} info${top.length ? " | " + top.join("; ") : ""}`,
      );
    } catch {
      add("code", "Semgrep SAST", "WARN", "no result file (see security-report/semgrep.log)");
    }
    console.log("  running osv-scanner ...");
    const osv = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${src}:/src:ro`,
        "ghcr.io/google/osv-scanner:latest",
        "scan",
        "source",
        "-r",
        "--format",
        "json",
        "/src",
      ],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
    fs.writeFileSync(path.join(OUT, "osv.json"), osv.stdout || "");
    try {
      const j = JSON.parse(osv.stdout);
      const vulns = [];
      for (const r of j.results ?? [])
        for (const pk of r.packages ?? [])
          for (const v of pk.vulnerabilities ?? [])
            vulns.push(`${pk.package.name}@${pk.package.version} ${v.id}`);
      const uniq = [...new Set(vulns)];
      add(
        "code",
        "OSV dependency scan",
        uniq.length ? "WARN" : "PASS",
        uniq.length
          ? `${uniq.length} known vulnerabilities | ${uniq.slice(0, 8).join("; ")}`
          : "no known vulnerable dependencies",
      );
    } catch {
      add(
        "code",
        "OSV dependency scan",
        "WARN",
        "could not parse output (see security-report/osv.json)",
      );
    }

    // Trivy filesystem: vulnerable deps + secrets + Dockerfile/IaC misconfig
    console.log("  running trivy ...");
    const tv = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${src}:/src`,
        "aquasec/trivy:latest",
        "fs",
        "--scanners",
        "vuln,secret,misconfig",
        "--severity",
        "MEDIUM,HIGH,CRITICAL",
        "--skip-dirs",
        "/src/node_modules",
        "--skip-dirs",
        "/src/.next",
        "--skip-dirs",
        "/src/security-report",
        "--format",
        "json",
        "--output",
        "/src/security-report/trivy.json",
        "/src",
      ],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
    fs.writeFileSync(path.join(OUT, "trivy.log"), (tv.stdout || "") + (tv.stderr || ""));
    try {
      const j = JSON.parse(fs.readFileSync(path.join(OUT, "trivy.json"), "utf8"));
      const sev = { CRITICAL: 0, HIGH: 0, MEDIUM: 0 };
      const names = [];
      for (const r of j.Results ?? [])
        for (const x of [
          ...(r.Vulnerabilities ?? []),
          ...(r.Misconfigurations ?? []),
          ...(r.Secrets ?? []),
        ]) {
          sev[x.Severity] = (sev[x.Severity] || 0) + 1;
          if (x.Severity !== "MEDIUM" && names.length < 8)
            names.push(`${r.Target} ${x.VulnerabilityID || x.ID || x.RuleID}`);
        }
      add(
        "code",
        "Trivy (deps + secrets + Docker/IaC)",
        sev.CRITICAL ? "FAIL" : sev.HIGH ? "WARN" : sev.MEDIUM ? "INFO" : "PASS",
        `${sev.CRITICAL} critical, ${sev.HIGH} high, ${sev.MEDIUM} medium${names.length ? " | " + names.join("; ") : ""}`,
      );
    } catch {
      add("code", "Trivy", "WARN", "no result (see security-report/trivy.log)");
    }
    // Gitleaks: secrets in files + git history
    console.log("  running gitleaks ...");
    const gl = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${src}:/src`,
        "zricethezav/gitleaks:latest",
        "detect",
        "--source",
        "/src",
        "--report-format",
        "json",
        "--report-path",
        "/src/security-report/gitleaks.json",
        "--redact",
        "--no-banner",
      ],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
    fs.writeFileSync(path.join(OUT, "gitleaks.log"), (gl.stdout || "") + (gl.stderr || ""));
    try {
      const j = JSON.parse(fs.readFileSync(path.join(OUT, "gitleaks.json"), "utf8"));
      add(
        "code",
        "Gitleaks (secrets in code + git history)",
        j.length ? "FAIL" : "PASS",
        j.length
          ? `${j.length} possible secrets | ${j
              .slice(0, 6)
              .map((x) => `${x.File}:${x.StartLine} ${x.RuleID}`)
              .join("; ")}`
          : "no secrets found",
      );
    } catch {
      add("code", "Gitleaks", "WARN", "no report (see security-report/gitleaks.log)");
    }
    // Hadolint: Dockerfile best practice
    for (const df of ["infra/Dockerfile.api", "infra/Dockerfile.web"]) {
      if (!fs.existsSync(df)) continue;
      const hl = spawnSync(
        "docker",
        ["run", "--rm", "-i", "hadolint/hadolint", "hadolint", "--format", "json", "-"],
        { input: fs.readFileSync(df), encoding: "utf8" },
      );
      try {
        const j = JSON.parse(hl.stdout || "[]");
        const bad = j.filter((x) => ["error", "warning"].includes(x.level));
        add(
          "code",
          `Hadolint ${df}`,
          bad.some((x) => x.level === "error") ? "WARN" : bad.length ? "INFO" : "PASS",
          bad.length
            ? bad
                .slice(0, 5)
                .map((x) => `L${x.line} ${x.code}`)
                .join("; ")
            : "clean",
        );
      } catch {
        add("code", `Hadolint ${df}`, "SKIP", "no output");
      }
    }
  }
  // npm audit (no Docker needed)
  console.log("  running npm audit ...");
  const na = spawnSync("npm audit --omit=dev --json", {
    encoding: "utf8",
    shell: true,
    maxBuffer: 1 << 28,
  });
  try {
    const j = JSON.parse(na.stdout);
    const v = j.metadata?.vulnerabilities ?? {};
    fs.writeFileSync(path.join(OUT, "npm-audit.json"), na.stdout);
    add(
      "code",
      "npm audit (production deps)",
      v.critical ? "FAIL" : v.high ? "WARN" : v.moderate ? "INFO" : "PASS",
      `${v.critical || 0} critical, ${v.high || 0} high, ${v.moderate || 0} moderate, ${v.low || 0} low`,
    );
  } catch {
    add("code", "npm audit", "SKIP", "could not run");
  }
  {
  }
} else add("code", "Semgrep / OSV", "SKIP", "--skip-code");

// ── 10. Attack simulation (--attack): safe-by-design, local/staging only ─────
if (args.has("--attack") && apiUp.ok) {
  console.log("\nAttack simulation");
  const hdr = (cookie, extra = {}) => ({
    "Content-Type": "application/json",
    Origin: WEB,
    ...(cookie ? { Cookie: cookie } : {}),
    ...extra,
  });
  // 10a. HTTP verb tampering on protected routes
  for (const m of ["PUT", "PATCH", "DELETE", "OPTIONS"]) {
    const r = await req(API + "/api/v1/tasks", {
      method: m,
      headers: hdr(),
      body: ["PUT", "PATCH"].includes(m) ? "{}" : undefined,
    });
    add(
      "attack",
      `Verb tampering ${m} /tasks (no session)`,
      (r.status < 500 && ![200, 201, 204].includes(r.status)) || (m === "OPTIONS" && r.status < 500)
        ? "PASS"
        : "FAIL",
      `HTTP ${r.status}`,
    );
  }
  // 10b. Hostile bodies must be rejected cleanly (never 500)
  const deep = "[".repeat(5000) + "]".repeat(5000);
  for (const [name, body] of [
    ["Deeply nested JSON", deep],
    ["Huge array", JSON.stringify({ email: Array(50000).fill("a") })],
    ["Null byte in email", JSON.stringify({ email: "a@b.co\u0000x", password: "x" })],
    [
      "CRLF header injection in email",
      JSON.stringify({ email: "a@b.co\r\nX-Injected: 1", password: "x" }),
    ],
    [
      "Unicode overflow password",
      JSON.stringify({ email: "a@b.co", password: "\u{1F4A5}".repeat(4000) }),
    ],
    ["Wrong content type", "email=a@b.co&password=x"],
  ]) {
    const r = await post(
      "/api/v1/auth/login",
      body,
      name === "Wrong content type"
        ? { "Content-Type": "application/x-www-form-urlencoded", Origin: WEB }
        : json,
    );
    add(
      "attack",
      name,
      r.status >= 400 && r.status < 500 && !leaks(r.text) && !r.headers.get("x-injected")
        ? "PASS"
        : "FAIL",
      `HTTP ${r.status}, ${r.ms}ms`,
    );
  }
  // 10c. Origin: null and reflected payload in 404 path
  const nullOrigin = await req(API + "/api/v1/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "null", Cookie: "hawl_session=x" },
    body: "{}",
  });
  add(
    "attack",
    "Origin: null with cookie is blocked",
    [401, 403].includes(nullOrigin.status) ? "PASS" : "FAIL",
    `HTTP ${nullOrigin.status}`,
  );
  const refl = await req(API + "/%3Cscript%3Ealert(1)%3C/script%3E");
  add(
    "attack",
    "404 path does not reflect markup",
    /<script>alert/i.test(refl.text) ? "FAIL" : "PASS",
  );
  // 10d. Burst / race: 60 parallel bad logins must never crash the API
  const burst = await Promise.all(
    Array.from({ length: 60 }, (_, i) =>
      post("/api/v1/auth/login", { email: `burst${i}@example.test`, password: "WrongPassword!1" }),
    ),
  );
  const bad5 = burst.filter((r) => r.status >= 500 || r.status === 0).length;
  add(
    "attack",
    "60 parallel logins: no 5xx / crash",
    bad5 ? "FAIL" : "PASS",
    `${burst.filter((r) => r.status === 429).length} throttled, ${bad5} errors`,
  );
  const alive = await req(API + "/health");
  add(
    "attack",
    "API still healthy after burst",
    alive.status === 200 ? "PASS" : "FAIL",
    `HTTP ${alive.status}`,
  );

  // 10e. Authenticated: session invalidation + horizontal access (needs TEST_EMAIL/TEST_PASSWORD, optional TEST_EMAIL2/TEST_PASSWORD2)
  const loginAs = async (email, password) => {
    const r = await post("/api/v1/auth/login", { email, password });
    const ck = r.headers.getSetCookie?.() ?? [];
    return r.status === 200 && ck.length
      ? { cookie: ck.map((c) => c.split(";")[0]).join("; "), cookies: ck }
      : null;
  };
  const A = process.env.TEST_EMAIL
    ? await loginAs(process.env.TEST_EMAIL, process.env.TEST_PASSWORD)
    : null;
  if (A) {
    const csrfCookie = A.cookies.map((c) => c.split(";")[0]).find((c) => /csrf/i.test(c));
    if (csrfCookie) {
      const token = decodeURIComponent(csrfCookie.split("=").slice(1).join("="));
      const out = await req(API + "/api/v1/auth/logout", {
        method: "POST",
        headers: hdr(A.cookie, { "X-CSRF-Token": token }),
      });
      const reuse = await req(API + "/api/v1/auth/me", { headers: hdr(A.cookie) });
      add(
        "attack",
        "Session is dead after logout (replay old cookie)",
        reuse.status === 401 ? "PASS" : "FAIL",
        `logout HTTP ${out.status}, replay HTTP ${reuse.status}`,
      );
    } else add("attack", "Session replay after logout", "SKIP", "no CSRF cookie found");
    const A2 = await loginAs(process.env.TEST_EMAIL, process.env.TEST_PASSWORD);
    const B = process.env.TEST_EMAIL2
      ? await loginAs(
          process.env.TEST_EMAIL2,
          process.env.TEST_PASSWORD2 || process.env.TEST_PASSWORD,
        )
      : null;
    if (A2 && B) {
      const idsOf = (t) => {
        try {
          const j = JSON.parse(t);
          const arr = Array.isArray(j) ? j : j.items || j.data || j.tasks || j.tickets || [];
          return arr
            .map((x) => x.id)
            .filter(Boolean)
            .slice(0, 25);
        } catch {
          return [];
        }
      };
      for (const ep of ["tasks", "tickets"]) {
        const aList = await req(`${API}/api/v1/${ep}`, { headers: hdr(A2.cookie) });
        const bList = await req(`${API}/api/v1/${ep}`, { headers: hdr(B.cookie) });
        const bIds = new Set(idsOf(bList.text));
        const aOnly = idsOf(aList.text).filter((id) => !bIds.has(id));
        let leaked = 0;
        for (const id of aOnly)
          if ((await req(`${API}/api/v1/${ep}/${id}`, { headers: hdr(B.cookie) })).status === 200)
            leaked++;
        add(
          "attack",
          `IDOR: user B opens user A's ${ep} by id`,
          leaked ? "FAIL" : "PASS",
          aOnly.length
            ? `${leaked} of ${aOnly.length} A-only items readable by B`
            : "A has no items B cannot already see (nothing to test)",
        );
      }
      const uA = await req(`${API}/api/v1/users`, { headers: hdr(B.cookie) });
      add(
        "attack",
        "Privilege: user B listing /users",
        "INFO",
        `HTTP ${uA.status} (403 expected if B is not Admin/Dean)`,
      );
    } else
      add(
        "attack",
        "IDOR / privilege tests",
        "SKIP",
        "set TEST_EMAIL2 (a second user in another role/office; password defaults to TEST_PASSWORD) - or login for it failed (2FA on?)",
      );
  } else add("attack", "Authenticated attack tests", "SKIP", "set TEST_EMAIL / TEST_PASSWORD");

  // 10f. ZAP full ACTIVE scan (real attacks: SQLi, XSS, path traversal...). Slow: capped at 15 min per target.
  if (!args.has("--skip-zap") && dockerOk) {
    for (const [name, url] of [
      ["web", WEB],
      ["api", API + "/health"],
    ]) {
      console.log(`  running ZAP active scan (${name}) - up to 15 min ...`);
      const toDocker = (u) => u.replace(/localhost|127\.0\.0\.1/, "host.docker.internal");
      const r = spawnSync(
        "docker",
        [
          "run",
          "--rm",
          "--add-host=host.docker.internal:host-gateway",
          "-v",
          `${OUT}:/zap/wrk`,
          "ghcr.io/zaproxy/zaproxy:stable",
          "zap-full-scan.py",
          "-t",
          toDocker(url),
          "-r",
          `zap-active-${name}.html`,
          "-J",
          `zap-active-${name}.json`,
          "-T",
          "15",
          "-I",
        ],
        { encoding: "utf8", maxBuffer: 1 << 28 },
      );
      const out = (r.stdout || "") + (r.stderr || "");
      fs.writeFileSync(path.join(OUT, `zap-active-${name}.log`), out);
      const fail = [...out.matchAll(/^FAIL-NEW: (.+?) \[\d+\]/gm)].map((m) => m[1]);
      const warn = [...out.matchAll(/^WARN-NEW: (.+?) \[\d+\]/gm)].map((m) => m[1]);
      add(
        "attack",
        `ZAP active attack scan (${name})`,
        fail.length ? "FAIL" : warn.length ? "WARN" : "PASS",
        `fail: ${fail.join("; ") || "none"} | warn: ${warn.slice(0, 8).join("; ") || "none"}`,
      );
    }
  }
} else if (!args.has("--attack"))
  add(
    "attack",
    "Attack simulation",
    "SKIP",
    "add --attack to run it: npm run security:scan -- --attack",
  );

// ── Word report (no dependencies: hand-built .docx) ──────────────────────────
const NAVY = "14284B",
  GOLD = "C9A227",
  PALE = "F7F1DC",
  COLORS = { PASS: "2E7D32", FAIL: "C62828", WARN: "B7791F", INFO: "1565C0", SKIP: "6B7280" };
const esc = (t) =>
  String(t ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const run = (t, o = {}) =>
  `<w:r><w:rPr>${o.font ? `<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}"/>` : ""}${o.b ? "<w:b/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}<w:sz w:val="${o.sz || 21}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (t, o = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}${o.border ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${GOLD}"/></w:pBdr>` : ""}<w:spacing w:before="${o.before ?? 60}" w:after="${o.after ?? 60}"/>${o.center ? '<w:jc w:val="center"/>' : ""}</w:pPr>${run(t, o)}</w:p>`;
const cell = (t, w, o = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}</w:tcPr><w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${run(t, { sz: 18, ...o })}</w:p></w:tc>`;
function table(headers, rows, widths, statusCol = -1) {
  const b = `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((x) => `<w:${x} w:val="single" w:sz="4" w:color="D9CFA8"/>`).join("")}</w:tblBorders>`;
  const head = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers.map((h, i) => cell(h, widths[i], { b: 1, color: "FFFFFF", fill: NAVY })).join("")}</w:tr>`;
  const body = rows
    .map(
      (r, ri) =>
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => (i === statusCol ? cell(c, widths[i], { b: 1, color: "FFFFFF", fill: COLORS[c] || "6B7280" }) : cell(c, widths[i], { fill: ri % 2 ? PALE : undefined }))).join("")}</w:tr>`,
    )
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${b}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${head}${body}</w:tbl>${para("", { after: 120 })}`;
}
function crc32(buf) {
  return zlib.crc32
    ? zlib.crc32(buf)
    : (() => {
        let c,
          crc = ~0;
        for (const x of buf) {
          c = (crc ^ x) & 0xff;
          for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          crc = (crc >>> 8) ^ c;
        }
        return ~crc >>> 0;
      })();
}
function zip(files) {
  const parts = [],
    central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.isBuffer(text) ? text : Buffer.from(text, "utf8"),
      nm = Buffer.from(name),
      crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x0800, 6);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nm.length, 26);
    parts.push(h, nm, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nm.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, nm);
    offset += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

function findLogo(names) {
  for (const base of [".", "apps/web/public", "apps/api/public", "public", "assets"])
    for (const n of names) {
      const f = path.join(base, n);
      if (fs.existsSync(f) && fs.statSync(f).size < 6e6) return f;
    }
  return null;
}
function pngSize(buf) {
  return buf.readUInt32BE(1) === 0x504e47 || buf.slice(1, 4).toString() === "PNG"
    ? [buf.readUInt32BE(16), buf.readUInt32BE(20)]
    : [1, 1];
}
function imgXml(rid, id, buf, heightIn) {
  const [w, h] = pngSize(buf),
    cy = Math.round(heightIn * 914400),
    cx = Math.round((cy * w) / h);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="logo${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="logo${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}
function buildDocx() {
  const cnt = (s) => results.filter((r) => r.status === s).length;
  const readJson = (f) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
    } catch {
      return null;
    }
  };
  const readLog = (f, n = 60) => {
    try {
      return fs.readFileSync(path.join(OUT, f), "utf8").split(/\r?\n/).slice(0, n);
    } catch {
      return [];
    }
  };
  const body = [];
  const appLogo = findLogo(["logo.png"]),
    uniLogo = findLogo(["uoh.png", "uni.png", "university.png"]);
  const appBuf = appLogo ? fs.readFileSync(appLogo) : null,
    uniBuf = uniLogo ? fs.readFileSync(uniLogo) : null;
  if (appBuf || uniBuf)
    body.push(
      `<w:p><w:pPr><w:spacing w:before="600" w:after="200"/></w:pPr>${appBuf ? imgXml("rIdImg1", 101, appBuf, 1.1) : ""}${appBuf && uniBuf ? run("      ") : ""}${uniBuf ? imgXml("rIdImg2", 102, uniBuf, 1.1) : ""}</w:p>`,
    );
  body.push(
    para("HAWLHAYE", {
      sz: 56,
      b: 1,
      color: NAVY,
      before: appBuf || uniBuf ? 200 : 1200,
      after: 0,
    }),
  );
  body.push(para("Security Scan Report", { sz: 36, color: GOLD, b: 1, after: 120, border: 1 }));
  body.push(para(`Generated ${new Date().toLocaleString()}`, { color: "6B7280" }));
  body.push(para(`Web: ${WEB}    API: ${API}`, { color: "6B7280", after: 240 }));
  body.push(
    table(
      ["Passed", "Failed", "Warnings", "Info", "Skipped"],
      [
        [
          String(cnt("PASS")),
          String(cnt("FAIL")),
          String(cnt("WARN")),
          String(cnt("INFO")),
          String(cnt("SKIP")),
        ],
      ],
      [1800, 1800, 1800, 1800, 1800],
    ),
  );
  body.push(para("1. Needs attention", { style: "Heading1" }));
  const att = results.filter((r) => r.status === "FAIL" || r.status === "WARN");
  body.push(
    att.length
      ? table(
          ["Status", "Area", "Check", "Detail"],
          att.map((r) => [r.status, r.area, r.name, r.detail]),
          [900, 1100, 2800, 4200],
          0,
        )
      : para("Nothing needs attention."),
  );
  body.push(para("2. All checks", { style: "Heading1" }));
  body.push(
    table(
      ["Status", "Area", "Check", "Detail"],
      results.map((r) => [r.status, r.area, r.name, r.detail]),
      [900, 1100, 2800, 4200],
      0,
    ),
  );
  const alerts = [];
  for (const n of ["web", "api"])
    for (const site of readJson(`zap-${n}.json`)?.site ?? [])
      for (const a of site.alerts ?? [])
        alerts.push([
          n,
          (a.riskdesc || "").split(" ")[0],
          a.name,
          String(a.instances?.length ?? a.count ?? ""),
          (a.solution || "")
            .replace(/<[^>]+>/g, " ")
            .trim()
            .slice(0, 260),
        ]);
  body.push(para("3. ZAP alerts", { style: "Heading1" }));
  body.push(
    alerts.length
      ? table(
          ["Target", "Risk", "Alert", "Hits", "Suggested fix"],
          alerts,
          [800, 900, 2700, 700, 4900],
        )
      : para("No ZAP data (scan skipped or no alerts)."),
  );
  const nuc = (
    fs.existsSync(path.join(OUT, "nuclei.jsonl"))
      ? fs.readFileSync(path.join(OUT, "nuclei.jsonl"), "utf8").trim().split("\n").filter(Boolean)
      : []
  )
    .map((l) => {
      try {
        const j = JSON.parse(l);
        return [j.info?.severity || "", j.info?.name || "", j["matched-at"] || ""];
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  body.push(para("4. Nuclei findings", { style: "Heading1" }));
  body.push(
    nuc.length
      ? table(["Severity", "Template", "Matched at"], nuc, [1200, 4000, 4800])
      : para("No Nuclei findings."),
  );
  const rd = (f) => readJson(f);
  const code = [];
  for (const r of rd("semgrep.json")?.results ?? [])
    if (r.extra?.severity !== "INFO")
      code.push([
        "Semgrep",
        r.extra.severity,
        r.path.replace(/^\/src\//, "") + ":" + r.start.line,
        (r.extra.message || r.check_id).slice(0, 220),
      ]);
  for (const r of rd("trivy.json")?.Results ?? [])
    for (const x of [
      ...(r.Vulnerabilities ?? []),
      ...(r.Misconfigurations ?? []),
      ...(r.Secrets ?? []),
    ])
      if (x.Severity !== "MEDIUM")
        code.push([
          "Trivy",
          x.Severity,
          r.Target,
          `${x.VulnerabilityID || x.ID || x.RuleID}: ${(x.Title || x.PkgName || "").slice(0, 180)}`,
        ]);
  for (const x of rd("gitleaks.json") ?? [])
    code.push(["Gitleaks", "HIGH", `${x.File}:${x.StartLine}`, x.RuleID]);
  body.push(para("5. Code, dependency and secret findings", { style: "Heading1" }));
  body.push(
    code.length
      ? table(
          ["Tool", "Severity", "Location", "Detail"],
          code.slice(0, 150),
          [1100, 1000, 3300, 4600],
        )
      : para("No findings above medium severity, or the code scanners did not run."),
  );
  body.push(para("6. Log excerpts", { style: "Heading1" }));
  for (const f of ["zap-web.log", "zap-api.log", "nuclei.log"]) {
    const lines = readLog(f);
    if (!lines.length) continue;
    body.push(para(f, { b: 1, color: NAVY, before: 160 }));
    for (const l of lines)
      body.push(para(l.slice(0, 160), { font: "Consolas", sz: 15, before: 0, after: 0 }));
  }
  body.push(para("7. Full run log", { style: "Heading1" }));
  for (const l of runLog.slice(0, 600))
    body.push(para(l.slice(0, 170), { font: "Consolas", sz: 15, before: 0, after: 0 }));
  const W =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${GOLD}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${NAVY}"/><w:sz w:val="30"/></w:rPr></w:style></w:styles>`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body.join("")}<w:sectPr>${appBuf ? '<w:headerReference w:type="default" r:id="rIdHdr"/>' : ""}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1200" w:right="1100" w:bottom="1100" w:left="1100" w:header="600" w:footer="600"/></w:sectPr></w:body></w:document>`;
  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "word/document.xml": doc,
    "word/styles.xml": styles,
  };
  const rels = [];
  if (appBuf) {
    files["word/media/logo1.png"] = appBuf;
    rels.push(
      `<Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo1.png"/>`,
    );
  }
  if (uniBuf) {
    files["word/media/logo2.png"] = uniBuf;
    rels.push(
      `<Relationship Id="rIdImg2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo2.png"/>`,
    );
  }
  if (appBuf) {
    rels.push(
      `<Relationship Id="rIdHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`,
    );
    files["word/header1.xml"] =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${W}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${GOLD}"/></w:pBdr></w:pPr>${imgXml("rIdImg1", 201, appBuf, 0.35)}${run("   HAWLHAYE  |  Security Scan Report", { color: NAVY, b: 1, sz: 18 })}</w:p></w:hdr>`;
    files["word/_rels/header1.xml.rels"] =
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo1.png"/></Relationships>`;
    files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
      "</Types>",
      `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>`,
    );
  }
  files["[Content_Types].xml"] = files["[Content_Types].xml"].replace(
    '<Default Extension="xml"',
    '<Default Extension="png" ContentType="image/png"/><Default Extension="xml"',
  );
  files["word/_rels/document.xml.rels"] = files["word/_rels/document.xml.rels"].replace(
    "</Relationships>",
    rels.join("") + "</Relationships>",
  );
  const file = path.join(OUT, "HAWLHAYE-security-report.docx");
  fs.writeFileSync(file, zip(files));
  return file;
}

// ── Report ────────────────────────────────────────────────────────────────────
const c = (s) => results.filter((r) => r.status === s).length;
const md = [
  `# HAWLHAYE security scan`,
  `- Date: ${new Date().toISOString()}`,
  `- Web: ${WEB}  |  API: ${API}`,
  `- **${c("PASS")} passed, ${c("FAIL")} FAILED, ${c("WARN")} warnings, ${c("INFO")} info, ${c("SKIP")} skipped**`,
  ``,
  `## Needs attention`,
  ...(results
    .filter((r) => r.status === "FAIL" || r.status === "WARN")
    .map((r) => `- **${r.status}** [${r.area}] ${r.name}: ${r.detail}`) || []),
  ...(c("FAIL") + c("WARN") === 0 ? ["- nothing"] : []),
  ``,
  `## All results`,
  `| Status | Area | Check | Detail |`,
  `|---|---|---|---|`,
  ...results.map(
    (r) => `| ${r.status} | ${r.area} | ${r.name} | ${String(r.detail).replace(/\|/g, "/")} |`,
  ),
].join("\n");
fs.writeFileSync(path.join(OUT, "summary.md"), md);
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
let docxPath = "";
try {
  docxPath = buildDocx();
} catch (e) {
  console.log("Word report failed: " + e.message);
}
console.log(`\n${c("PASS")} passed, ${c("FAIL")} failed, ${c("WARN")} warnings.`);
console.log(`Report: ${path.join(OUT, "summary.md")}   <- upload this file to me`);
if (docxPath) console.log(`Word report: ${docxPath}`);
process.exit(c("FAIL") ? 1 : 0);
