"use client";

import { RoleNames } from "./RoleNames";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  CreditCard,
  Crown,
  ImagePlus,
  Layers,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { fileToLogoDataUrl } from "@/lib/logo";
import { safeImageUrl } from "@/lib/safe-url";
import type { AppConfig } from "./appConfig";
import BillingSection from "./BillingSection";
import ProviderConsole from "./ProviderConsole";

type PlanKey = "FREE" | "STARTER" | "BUSINESS" | "ENTERPRISE";
type Limits = {
  label: string;
  users: number | null;
  offices: number | null;
  storageMb: number | null;
  subOrgs: number | null;
};
type Summary = {
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    edition: "EDUCATION" | "BUSINESS";
    roleLabels: Record<string, string> | null;
    plan: PlanKey;
    status: "ACTIVE" | "SUSPENDED";
    trialEndsAt: string | null;
    parent: { id: string; name: string } | null;
  };
  limits: Limits;
  usage: { users: number; offices: number; subOrgs: number; storageMb: number };
  canHaveSubOrgs: boolean;
  plans: (Limits & { key: PlanKey })[];
  isProvider: boolean;
};
type Child = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  plan: PlanKey;
  status: "ACTIVE" | "SUSPENDED";
  users: number;
};
type VendorOrg = Child & { trialEndsAt: string | null; parentName: string | null; tasks: number };

const field =
  "w-full rounded-xl border border-border bg-app px-4 py-2.5 text-sm text-primary outline-none focus:border-accent";
const lab = "text-xs font-bold uppercase tracking-wider text-muted";
const btn =
  "inline-flex items-center gap-2 rounded-xl border border-border bg-app px-4 py-2 text-sm font-bold text-primary transition hover:border-accent disabled:opacity-50";
const btnPrimary =
  "inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-text transition hover:bg-accent-hover disabled:opacity-50";

const fmt = (n: number | null, unit = "") =>
  n === null ? "Unlimited" : `${n.toLocaleString()}${unit}`;
const mb = (n: number | null) =>
  n === null ? "Unlimited" : n >= 1024 ? `${(n / 1024).toFixed(n % 1024 ? 1 : 0)} GB` : `${n} MB`;
const errMsg = (e: unknown) =>
  e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong.";

function StatusBadge({ status }: { status: "ACTIVE" | "SUSPENDED" }) {
  return status === "ACTIVE" ? (
    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-500">
      Active
    </span>
  ) : (
    <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-black text-red-400">
      Suspended
    </span>
  );
}

function Meter({
  label,
  used,
  max,
  unit,
}: {
  label: string;
  used: number;
  max: number | null;
  unit?: (n: number) => string;
}) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const bar = pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-400" : "bg-emerald-500";
  const show = unit ?? ((n: number) => String(n));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-bold text-primary">{label}</span>
        <span className={pct >= 100 ? "font-bold text-red-400" : "text-secondary"}>
          {show(used)} / {max === null ? "Unlimited" : show(max)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-border">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${max ? pct : 4}%` }} />
      </div>
    </div>
  );
}

function Logo({ src, name, size = 56 }: { src: string | null; name: string; size?: number }) {
  const safe = safeImageUrl(src);
  return safe ? (
    <img
      src={safe}
      alt={`${name} logo`}
      width={size}
      height={size}
      className="rounded-xl border border-border bg-white object-contain"
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      className="grid place-items-center rounded-xl border border-border bg-app text-muted"
      style={{ width: size, height: size }}
    >
      <Building2 size={size / 2} />
    </div>
  );
}

export function SaasPanel({
  value,
  onChange,
}: {
  value: AppConfig;
  onChange: (next: AppConfig) => void;
  universityName?: string;
}) {
  const [sum, setSum] = useState<Summary | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [kids, setKids] = useState<Child[]>([]);
  const [vendor, setVendor] = useState<VendorOrg[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [kid, setKid] = useState({ name: "", adminName: "", adminEmail: "", adminPassword: "" });
  const fileRef = useRef<HTMLInputElement>(null);

  const b = value.billing;
  const setB = <K extends keyof AppConfig["billing"]>(k: K, v: AppConfig["billing"][K]) =>
    onChange({ ...value, billing: { ...b, [k]: v } });

  const load = useCallback(async () => {
    try {
      const s = await api<Summary>("/org");
      setSum(s);
      setName(s.organization.name);
      if (s.canHaveSubOrgs)
        setKids((await api<{ organizations: Child[] }>("/org/children")).organizations);
      else setKids([]);
      if (s.isProvider)
        setVendor((await api<{ organizations: VendorOrg[] }>("/org/all")).organizations);
    } catch (e) {
      setLoadErr(errMsg(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, okText: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ ok: true, text: okText });
      await load();
      return true;
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loadErr)
    return (
      <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
        {loadErr}
      </p>
    );
  if (!sum) return <p className="text-sm text-secondary">Loading…</p>;

  const o = sum.organization;
  const lim = sum.limits;
  const isChild = Boolean(o.parent);
  const jsonBody = (x: object) => ({ method: "PATCH", body: JSON.stringify(x) });

  const onLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    await run(async () => {
      const logoUrl = await fileToLogoDataUrl(f);
      await api("/org", jsonBody({ logoUrl }));
    }, "Logo updated.");
  };

  return (
    <div className="space-y-10">
      {notice && (
        <div
          role="status"
          className={`rounded-xl border p-3 text-sm font-bold ${notice.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" : "border-red-500/30 bg-red-500/10 text-red-400"}`}
        >
          {notice.text}
        </div>
      )}

      {/* Organisation profile */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
          <Building2 size={18} className="text-accent" /> Organisation profile
        </h2>
        <div className="flex flex-wrap items-start gap-5 rounded-2xl border border-border bg-app/40 p-5">
          <div className="space-y-2">
            <Logo src={o.logoUrl} name={o.name} size={96} />
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={onLogo}
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className={btn}
              >
                <ImagePlus size={14} /> Logo
              </button>
              {o.logoUrl && (
                <button
                  type="button"
                  disabled={busy}
                  title="Remove logo"
                  onClick={() =>
                    run(() => api("/org", jsonBody({ logoUrl: null })), "Logo removed.")
                  }
                  className={btn}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
          <div className="min-w-[240px] flex-1 space-y-3">
            <label className="block space-y-1.5">
              <span className={lab}>Organisation name</span>
              <input
                className={field}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3 text-sm text-secondary">
              <span>
                Workspace ID: <b className="text-primary">{o.slug}</b>
              </span>
              <StatusBadge status={o.status} />
              {isChild && (
                <span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-bold text-accent">
                  Sub-organisation of {o.parent!.name}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={busy || name.trim().length < 2 || name.trim() === o.name}
              onClick={() =>
                run(() => api("/org", jsonBody({ name: name.trim() })), "Organisation updated.")
              }
              className={btnPrimary}
            >
              <Check size={14} /> Save name
            </button>
            <p className="text-xs text-secondary">
              PNG, JPEG or WebP. The logo is resized automatically and shown in the sidebar, login
              and reports.
            </p>
          </div>
        </div>
      </section>

      <RoleNames edition={o.edition} current={o.roleLabels} onSaved={() => void load()} />

      {/* Plan & usage */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
          <Layers size={18} className="text-accent" /> Plan &amp; usage
        </h2>
        <div className="space-y-5 rounded-2xl border border-border bg-app/40 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-sm font-black text-accent-text">
              <Crown size={14} /> {lim.label}
            </span>
            {o.trialEndsAt && (
              <span className="text-sm text-secondary">
                Trial ends {new Date(o.trialEndsAt).toLocaleDateString()}
              </span>
            )}
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Meter label="Users" used={sum.usage.users} max={lim.users} />
            <Meter label="Offices" used={sum.usage.offices} max={lim.offices} />
            <Meter
              label="Storage"
              used={sum.usage.storageMb}
              max={lim.storageMb}
              unit={(n) => mb(n)}
            />
            <Meter label="Sub-organisations" used={sum.usage.subOrgs} max={lim.subOrgs} />
          </div>
          <p className="text-xs text-secondary">
            Limits are enforced by the server. When a limit is reached, adding more is blocked until
            you upgrade. To change your plan, contact your provider.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {sum.plans.map((p) => (
            <div
              key={p.key}
              className={`rounded-2xl border p-4 text-sm ${p.key === o.plan ? "border-accent bg-accent/10" : "border-border bg-app/50"}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-black text-primary">{p.label}</span>
                {p.key === o.plan && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-black text-accent-text">
                    CURRENT
                  </span>
                )}
              </div>
              <dl className="mt-3 space-y-1">
                {(
                  [
                    ["Users", fmt(p.users)],
                    ["Offices", fmt(p.offices)],
                    ["Storage", mb(p.storageMb)],
                    ["Sub-organisations", p.subOrgs === 0 ? "—" : fmt(p.subOrgs)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt className="text-secondary">{k}</dt>
                    <dd className="font-bold text-primary">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* Sub-organisations */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
              <Building2 size={18} className="text-accent" /> Sub-organisations
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-secondary">
              Separate workspaces under your organisation, each with its own users, offices, tasks
              and data. You can suspend or reactivate them. Premium plans only.
            </p>
          </div>
          {sum.canHaveSubOrgs && (
            <button type="button" onClick={() => setShowAdd((v) => !v)} className={btnPrimary}>
              <Plus size={16} /> Add sub-organisation
            </button>
          )}
        </div>

        {!sum.canHaveSubOrgs ? (
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-border p-4 text-sm text-secondary">
            <Lock size={18} className="mt-0.5 shrink-0 text-muted" />
            {isChild
              ? "Sub-organisations can't create their own sub-organisations."
              : `Sub-organisations are included in the Business and Enterprise plans. You are on ${lim.label}.`}
          </div>
        ) : (
          <>
            {showAdd && (
              <div className="grid gap-4 rounded-2xl border border-border bg-app/40 p-5 md:grid-cols-2">
                {(
                  [
                    ["name", "Sub-organisation name", "text"],
                    ["adminName", "Administrator full name", "text"],
                    ["adminEmail", "Administrator email", "email"],
                    [
                      "adminPassword",
                      "Temporary password (12+ chars, upper, lower, number)",
                      "password",
                    ],
                  ] as const
                ).map(([k, label, type]) => (
                  <label key={k} className="space-y-1.5">
                    <span className={lab}>{label}</span>
                    <input
                      className={field}
                      type={type}
                      autoComplete={type === "password" ? "new-password" : "off"}
                      value={kid[k]}
                      onChange={(e) => setKid({ ...kid, [k]: e.target.value })}
                    />
                  </label>
                ))}
                <div className="md:col-span-2">
                  <button
                    type="button"
                    disabled={busy || Object.values(kid).some((v) => !v.trim())}
                    onClick={async () => {
                      const ok = await run(
                        () => api("/org/children", { method: "POST", body: JSON.stringify(kid) }),
                        "Sub-organisation created. Its administrator can sign in now.",
                      );
                      if (ok) {
                        setKid({ name: "", adminName: "", adminEmail: "", adminPassword: "" });
                        setShowAdd(false);
                      }
                    }}
                    className={btnPrimary}
                  >
                    Create sub-organisation
                  </button>
                </div>
              </div>
            )}
            <OrgTable
              rows={kids.map((k) => ({ ...k, sub: k.slug }))}
              empty="No sub-organisations yet."
              action={(r) => (
                <button
                  type="button"
                  disabled={busy}
                  className={btn}
                  onClick={() =>
                    run(
                      () =>
                        api(
                          `/org/children/${r.id}`,
                          jsonBody({ status: r.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }),
                        ),
                      r.status === "ACTIVE"
                        ? "Sub-organisation suspended."
                        : "Sub-organisation reactivated.",
                    )
                  }
                >
                  {r.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                </button>
              )}
            />
          </>
        )}
      </section>

      {/* Vendor console (administrators of the vendor organisation only) */}
      {sum.isProvider && (
        <section className="space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
              <ShieldAlert size={18} className="text-accent" /> All customer organisations
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-secondary">
              Visible only to administrators of your own (vendor) organisation. Change a
              customer&apos;s plan or suspend their access. Suspended workspaces cannot sign in,
              including their sub-organisations.
            </p>
          </div>
          <ProviderConsole onChanged={load} />
          <OrgTable
            rows={vendor.map((v) => ({
              ...v,
              sub: v.parentName ? `${v.slug} · under ${v.parentName}` : v.slug,
            }))}
            empty="No organisations."
            action={(r) => (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Plan for ${r.name}`}
                  value={r.plan}
                  disabled={busy}
                  onChange={(e) =>
                    run(
                      () => api(`/org/all/${r.id}`, jsonBody({ plan: e.target.value })),
                      `${r.name} moved to ${e.target.value}.`,
                    )
                  }
                  className="rounded-lg border border-border bg-app px-2 py-1.5 text-sm text-primary"
                >
                  {sum.plans.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || r.id === o.id}
                  title={r.id === o.id ? "You cannot suspend your own organisation" : undefined}
                  className={btn}
                  onClick={() =>
                    run(
                      () =>
                        api(
                          `/org/all/${r.id}`,
                          jsonBody({ status: r.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }),
                        ),
                      r.status === "ACTIVE" ? `${r.name} suspended.` : `${r.name} reactivated.`,
                    )
                  }
                >
                  {r.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                </button>
              </div>
            )}
          />
        </section>
      )}

      <BillingSection />

      {/* Billing contact */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
          <CreditCard size={18} className="text-accent" /> Billing contact
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {(
            [
              ["contactName", "Contact name", 80, "text"],
              ["contactEmail", "Contact email", 120, "email"],
              ["address", "Address", 200, "text"],
              ["taxId", "Tax ID", 40, "text"],
            ] as const
          ).map(([k, label, max, type]) => (
            <label key={k} className="space-y-2">
              <span className={lab}>{label}</span>
              <input
                className={field}
                type={type}
                maxLength={max}
                value={b[k]}
                onChange={(e) => setB(k, e.target.value)}
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-secondary">Saved with the “Save Changes” button below.</p>
      </section>
    </div>
  );
}

function OrgTable<R extends Child & { sub: string; trialEndsAt?: string | null }>({
  rows,
  empty,
  action,
}: {
  rows: R[];
  empty: string;
  action: (r: R) => React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[640px] border-collapse text-start text-sm">
        <thead className="bg-app-soft/50 text-xs uppercase tracking-wider text-muted">
          <tr>
            <th className="p-3 text-start font-bold">Organisation</th>
            <th className="p-3 text-start font-bold">Users</th>
            <th className="p-3 text-start font-bold">Plan</th>
            <th className="p-3 text-start font-bold">Status</th>
            <th className="p-3 text-start font-bold">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="p-4 text-center text-secondary">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr
                key={r.id}
                className={`border-t border-border ${r.status === "SUSPENDED" ? "bg-red-500/5" : ""}`}
              >
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <Logo src={r.logoUrl} name={r.name} size={32} />
                    <div>
                      <p className="font-bold text-primary">{r.name}</p>
                      <p className="text-xs text-muted">{r.sub}</p>
                    </div>
                  </div>
                </td>
                <td className="p-3 text-secondary">{r.users}</td>
                <td className="p-3 text-secondary">{r.plan}</td>
                <td className="p-3">
                  <StatusBadge status={r.status} />
                </td>
                <td className="p-3">{action(r)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
