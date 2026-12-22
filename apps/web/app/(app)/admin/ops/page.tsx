"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Megaphone,
  RefreshCw,
  Trash2,
  TriangleAlert,
  XCircle,
} from "lucide-react";

type Check = { id: string; label: string; status: "ok" | "warn" | "fail"; detail: string };
type Diag = {
  checkedAt: string;
  runtime: {
    node: string;
    uptimeSeconds: number;
    rssMb: number;
    heapMb: number;
    load1: number;
    cpus: number;
    commit: string | null;
  };
  checks: Check[];
  summary: { ok: number; warn: number; fail: number };
};
type Org = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  paidUntil: string | null;
  users: number;
  features: Record<string, boolean>;
  billing: { periodDays: number; graceDays: number | null };
};
const FEATURE_LABELS: Record<string, string> = {
  reports: "Reports",
  dailyReports: "Daily reports",
  support: "Support",
  audit: "Audit log",
};
type Upd = {
  id: string;
  version: string;
  title: string;
  body: string;
  kind: string;
  stage: "DRAFT" | "SANDBOX" | "LIVE";
  publishedAt: string | null;
  createdAt: string;
};

const NEXT: Record<Upd["stage"], { to: Upd["stage"]; label: string } | null> = {
  DRAFT: { to: "SANDBOX", label: "Send to sandbox" },
  SANDBOX: { to: "LIVE", label: "Release to everyone" },
  LIVE: null,
};

const STAGE_COLORS: Record<Upd["stage"], string> = {
  DRAFT: "bg-slate-500/10 text-slate-500 border-slate-500/20",
  SANDBOX: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  LIVE: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
};

function uptime(s: number) {
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

// Checks that are optional in development and would otherwise just be noise.
// Payment integration checks are intentionally NOT in this list — the operator
// wants to keep seeing those so they know what still needs wiring up.
function isOptionalInDev(c: Check): boolean {
  const label = c.label.toLowerCase();
  const detail = c.detail.toLowerCase();
  if (label.includes("stripe") || label.includes("waafi")) return false;
  if (detail.includes("stripe_secret_key") || detail.includes("waafi_api_key")) return false;
  return (
    label.includes("sentry") ||
    label.includes("redis") ||
    label.includes("cache") ||
    label.includes("provisioning") ||
    label.includes("environment mode") ||
    detail.includes("sentry_dsn") ||
    detail.includes("redis_url") ||
    detail.includes("provider_api_key") ||
    detail.includes("node_env=development")
  );
}

const inputClass =
  "w-full rounded-xl border border-border bg-app px-3 py-2 text-sm text-primary placeholder-muted outline-none transition focus:border-accent focus:ring-1 focus:ring-accent/40";
const primaryBtn =
  "inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-text transition hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const cardClass = "rounded-2xl border border-border bg-panel p-4 md:p-5 shadow-sm";

export default function OpsPage() {
  const [diag, setDiag] = useState<Diag | null>(null);
  const [updates, setUpdates] = useState<Upd[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [running, setRunning] = useState(false);
  const [form, setForm] = useState({ version: "", title: "", body: "", kind: "patch" });

  const fail = (e: unknown) =>
    setError(e instanceof ApiError ? e.message : "Something went wrong.");

  const runDiag = useCallback(async () => {
    setRunning(true);
    try {
      setDiag((await api<{ data: Diag }>("/admin/ops/diagnostics")).data);
      setError(null);
    } catch (e) {
      fail(e);
    } finally {
      setRunning(false);
    }
  }, []);
  const loadUpdates = useCallback(async () => {
    try {
      setUpdates((await api<{ data: Upd[] }>("/admin/ops/updates")).data);
    } catch (e) {
      fail(e);
    }
  }, []);
  const loadOrgs = useCallback(async () => {
    try {
      setOrgs((await api<{ data: Org[] }>("/admin/ops/orgs")).data);
    } catch (e) {
      fail(e);
    }
  }, []);
  useEffect(() => {
    void runDiag();
    void loadUpdates();
    void loadOrgs();
  }, [runDiag, loadUpdates, loadOrgs]);

  async function saveBilling(o: Org, e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const grace = String(f.get("grace") ?? "").trim();
    const paid = String(f.get("paid") ?? "").trim();
    try {
      await api(`/admin/ops/orgs/${o.id}/billing`, {
        method: "PUT",
        body: JSON.stringify({
          periodDays: Number(f.get("period")),
          graceDays: grace === "" ? null : Number(grace),
          ...(paid ? { paidUntil: new Date(paid).toISOString() } : {}),
        }),
      });
      await loadOrgs();
    } catch (err) {
      fail(err);
    }
  }

  async function setFeature(o: Org, key: string, enabled: boolean) {
    try {
      await api(`/admin/ops/orgs/${o.id}/features`, {
        method: "PUT",
        body: JSON.stringify({ key, enabled }),
      });
      await loadOrgs();
    } catch (e) {
      fail(e);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/admin/ops/updates", { method: "POST", body: JSON.stringify(form) });
      setForm({ version: "", title: "", body: "", kind: "patch" });
      await loadUpdates();
    } catch (err) {
      fail(err);
    }
  }
  async function move(u: Upd, stage: Upd["stage"]) {
    if (stage === "LIVE" && !confirm("Release this to EVERY organisation now?")) return;
    try {
      await api(`/admin/ops/updates/${u.id}`, { method: "PATCH", body: JSON.stringify({ stage }) });
      await loadUpdates();
    } catch (err) {
      fail(err);
    }
  }
  async function remove(u: Upd) {
    if (!confirm("Delete this update?")) return;
    try {
      await api(`/admin/ops/updates/${u.id}`, { method: "DELETE" });
      await loadUpdates();
    } catch (err) {
      fail(err);
    }
  }

  // Filter out optional dev checks (Sentry, Redis, provisioning key, env mode)
  // but keep payment integration checks visible as requested.
  const isDev = diag?.checks.some((c) => /NODE_ENV=development/i.test(c.detail)) ?? false;
  const visibleChecks = (diag?.checks ?? []).filter((c) => !(isDev && isOptionalInDev(c)));
  const hiddenCount = (diag?.checks.length ?? 0) - visibleChecks.length;
  const summary = {
    ok: visibleChecks.filter((c) => c.status === "ok").length,
    warn: visibleChecks.filter((c) => c.status === "warn").length,
    fail: visibleChecks.filter((c) => c.status === "fail").length,
  };

  const Icon = ({ s }: { s: Check["status"] }) =>
    s === "ok" ? (
      <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />
    ) : s === "warn" ? (
      <TriangleAlert size={18} className="text-amber-500 shrink-0" />
    ) : (
      <XCircle size={18} className="text-red-500 shrink-0" />
    );

  return (
    <div className="w-full max-w-[1600px] mx-auto p-4 md:p-8 space-y-6 pb-12">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-accent">
            Platform
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-black text-primary">
            <Activity size={26} className="text-accent" /> Operations
          </h1>
          <p className="mt-2 text-sm text-secondary">
            eALIF only. Server diagnostics and staged updates for every organisation.
          </p>
        </div>
        <Link
          href="/admin/system"
          className="rounded-xl border border-border bg-app px-3 py-2 text-sm font-bold text-primary transition hover:bg-panel-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Live server metrics
        </Link>
      </header>

      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-500"
        >
          <AlertCircle size={16} className="shrink-0" /> {error}
        </p>
      )}

      {/* Diagnostics */}
      <section className={`${cardClass} space-y-4`} aria-labelledby="diag-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="diag-heading" className="text-lg font-bold text-primary">
            Diagnostics
          </h2>
          <button
            type="button"
            onClick={() => void runDiag()}
            disabled={running}
            className={primaryBtn}
          >
            {running ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
            Run checks
          </button>
        </div>

        {!diag && (
          <div className="space-y-2" aria-busy="true" aria-label="Loading diagnostics">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-xl border border-border bg-app"
                />
              ))}
            </div>
            <div className="h-4 w-64 animate-pulse rounded bg-app" />
            <ul className="grid gap-2 lg:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <li
                  key={i}
                  className="h-14 animate-pulse rounded-xl border border-border bg-app"
                />
              ))}
            </ul>
          </div>
        )}

        {diag && (
          <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <div className="rounded-xl border border-border bg-app p-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Passing
                </div>
                <div className="mt-0.5 text-2xl font-black text-emerald-500">
                  {summary.ok}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-app p-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Warnings
                </div>
                <div className="mt-0.5 text-2xl font-black text-amber-500">
                  {summary.warn}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-app p-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Failing
                </div>
                <div className="mt-0.5 text-2xl font-black text-red-500">
                  {summary.fail}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-app p-3">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Uptime
                </div>
                <div className="mt-0.5 text-2xl font-black text-accent">
                  {uptime(diag.runtime.uptimeSeconds)}
                </div>
              </div>
            </div>

            <p className="text-xs text-muted">
              Node {diag.runtime.node} · memory {diag.runtime.rssMb} MB · load{" "}
              {diag.runtime.load1} on {diag.runtime.cpus} CPU
              {diag.runtime.commit ? ` · build ${diag.runtime.commit}` : ""} · checked{" "}
              {new Date(diag.checkedAt).toLocaleTimeString()}
            </p>

            <ul className="grid gap-2 lg:grid-cols-2">
              {visibleChecks.map((c) => (
                <li
                  key={c.id}
                  className="flex items-start gap-3 rounded-xl border border-border bg-app p-3"
                >
                  <Icon s={c.status} />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-primary">{c.label}</div>
                    <div className="break-words text-xs text-secondary">{c.detail}</div>
                  </div>
                </li>
              ))}
            </ul>

            {isDev && hiddenCount > 0 && (
              <p className="text-xs text-muted">
                {hiddenCount} optional development check
                {hiddenCount === 1 ? "" : "s"} hidden. Payment integrations are still shown.
              </p>
            )}
          </>
        )}
      </section>

      {/* Customer orgs */}
      <section className={`${cardClass} space-y-3`} aria-labelledby="orgs-heading">
        <div>
          <h2 id="orgs-heading" className="text-lg font-bold text-primary">
            Customer organisations
          </h2>
          <p className="text-sm text-secondary">
            See every organisation and switch parts of the system on or off for each one.
          </p>
        </div>

        {orgs.length === 0 && (
          <p className="rounded-xl border border-dashed border-border bg-app p-4 text-center text-sm text-muted">
            No organisations.
          </p>
        )}

        <div className="grid gap-3 xl:grid-cols-2">
          {orgs.map((o) => (
            <div key={o.id} className="rounded-xl border border-border bg-app p-3">
              <div className="font-bold text-primary">{o.name}</div>
              <div className="text-xs text-muted">
                {o.slug} · {o.plan} · {o.status} · {o.users} users
                {o.paidUntil ? ` · paid until ${new Date(o.paidUntil).toLocaleDateString()}` : ""}
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(FEATURE_LABELS).map(([k, label]) => {
                  const on = o.features[k] ?? true;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => void setFeature(o, k, !on)}
                      aria-pressed={on}
                      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                        on
                          ? "border-accent/40 bg-accent/15 text-accent hover:bg-accent/20"
                          : "border-border bg-panel text-muted hover:text-primary"
                      }`}
                    >
                      {label}: {on ? "on" : "off"}
                    </button>
                  );
                })}
              </div>

              <form
                key={`${o.id}-${o.billing.periodDays}-${o.billing.graceDays}-${o.paidUntil}`}
                onSubmit={(e) => void saveBilling(o, e)}
                className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]"
              >
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Billing period (days)
                  <input
                    name="period"
                    type="number"
                    min={1}
                    max={3650}
                    defaultValue={o.billing.periodDays}
                    className={`${inputClass} mt-1`}
                    required
                  />
                </label>
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Grace days
                  <input
                    name="grace"
                    type="number"
                    min={0}
                    max={90}
                    defaultValue={o.billing.graceDays ?? ""}
                    className={`${inputClass} mt-1`}
                  />
                </label>
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  Paid until
                  <input
                    name="paid"
                    type="date"
                    defaultValue={o.paidUntil ? o.paidUntil.slice(0, 10) : ""}
                    className={`${inputClass} mt-1`}
                  />
                </label>
                <button type="submit" className={`${primaryBtn} self-end`}>
                  Save
                </button>
              </form>

              <p className="mt-2 text-xs text-muted">
                One paid month adds this many days. Access stops after paid-until plus grace.
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Updates */}
      <section className={`${cardClass} space-y-4`} aria-labelledby="updates-heading">
        <div>
          <h2
            id="updates-heading"
            className="flex items-center gap-2 text-lg font-bold text-primary"
          >
            <Megaphone size={20} className="text-accent" /> Updates &amp; patches
          </h2>
          <p className="text-sm text-secondary">
            Write a short note, test it in the sandbox (only eALIF sees it), then release it.
            Colleges see released notes as a banner and on the What&apos;s new page.
          </p>
        </div>

        <form
          onSubmit={create}
          className="grid gap-2 sm:grid-cols-[140px_1fr_180px]"
        >
          <input
            className={inputClass}
            placeholder="Version e.g. 6.1.1"
            value={form.version}
            onChange={(e) => setForm({ ...form, version: e.target.value })}
            required
          />
          <input
            className={inputClass}
            placeholder="Short title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
            minLength={3}
          />
          <select
            className={inputClass}
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value })}
          >
            <option value="patch">Patch</option>
            <option value="feature">New feature</option>
            <option value="maintenance">Maintenance</option>
            <option value="security">Security</option>
          </select>
          <textarea
            className={`${inputClass} sm:col-span-3`}
            rows={3}
            placeholder="What changed, in plain words"
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            required
            minLength={3}
          />
          <button
            type="submit"
            className={`${primaryBtn} sm:col-span-3 sm:justify-self-start`}
          >
            Save as draft
          </button>
        </form>

        <ul className="space-y-2">
          {updates.length === 0 && (
            <li className="rounded-xl border border-dashed border-border bg-app p-4 text-center text-sm text-muted">
              No updates yet.
            </li>
          )}
          {updates.map((u) => (
            <li key={u.id} className="rounded-xl border border-border bg-app p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STAGE_COLORS[u.stage]}`}
                >
                  {u.stage}
                </span>
                <span className="text-xs text-muted">
                  v{u.version} · {u.kind}
                </span>
              </div>
              <div className="mt-1 font-bold text-primary">{u.title}</div>
              <p className="whitespace-pre-wrap text-sm text-secondary">{u.body}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {NEXT[u.stage] && (
                  <button
                    type="button"
                    onClick={() => void move(u, NEXT[u.stage]!.to)}
                    className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-bold text-accent transition hover:bg-accent/20"
                  >
                    {NEXT[u.stage]!.label}
                  </button>
                )}
                {u.stage !== "DRAFT" && (
                  <button
                    type="button"
                    onClick={() => void move(u, "DRAFT")}
                    className="rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-panel-hover"
                  >
                    Pull back to draft
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void remove(u)}
                  className="flex items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-500/20"
                >
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
