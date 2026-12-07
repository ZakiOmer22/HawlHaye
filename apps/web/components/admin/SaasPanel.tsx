"use client";

import { useEffect, useState } from "react";
import { Building2, Check, CreditCard, FileText, Layers, Plus, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import type { AppConfig } from "./appConfig";
import { PLANS, type PlanDef } from "./plans";

type Usage = { users: number; offices: number; categories: number };

const field =
  "w-full rounded-xl border border-border bg-app px-4 py-2.5 text-sm text-primary outline-none focus:border-accent";
const lab = "text-xs font-bold uppercase tracking-wider text-muted";

function Meter({ label, used, max }: { label: string; used: number; max: number | null }) {
  const { t } = usePreferences();
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const bar = pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-400" : "bg-emerald-500";
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-bold text-primary">{label}</span>
        <span className="text-secondary">
          {used} / {max ?? t("plan.unlimited")}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-border">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${max ? pct : 4}%` }} />
      </div>
    </div>
  );
}

function limit(n: number | null, unit: string, unlimited: string): string {
  return n === null ? unlimited : `${n.toLocaleString()}${unit}`;
}

export function SaasPanel({
  value,
  onChange,
  universityName,
}: {
  value: AppConfig;
  onChange: (next: AppConfig) => void;
  universityName: string;
}) {
  const { t } = usePreferences();
  const [usage, setUsage] = useState<Usage | null>(null);
  const b = value.billing;
  const setB = <K extends keyof AppConfig["billing"]>(k: K, v: AppConfig["billing"][K]) =>
    onChange({ ...value, billing: { ...b, [k]: v } });
  const plan: PlanDef = PLANS.find((p) => p.id === b.plan) ?? PLANS[0];

  useEffect(() => {
    let cancelled = false;
    const safe = <T,>(p: Promise<T>) => p.catch(() => null);
    void (async () => {
      const [u, o, c] = await Promise.all([
        safe(api<{ data: unknown[] }>("/users")),
        safe(api<{ data: unknown[] }>("/offices?includeInactive=true")),
        safe(api<{ data: unknown[] }>("/categories?includeInactive=true")),
      ]);
      if (!cancelled)
        setUsage({
          users: u?.data.length ?? 0,
          offices: o?.data.length ?? 0,
          categories: c?.data.length ?? 0,
        });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const unl = t("plan.unlimited");
  const featureLabel = (f: PlanDef["features"][number]) =>
    t(`plan.feat.${f}` as "plan.feat.export");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start gap-3 rounded-xl border border-accent/30 bg-accent/10 p-4">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0 text-sm">
          <p className="font-bold text-primary">{t("plan.preview.title")}</p>
          <p className="mt-0.5 text-secondary">{t("plan.preview.desc")}</p>
        </div>
      </div>

      {/* Plans */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-primary">{t("plan.title")}</h2>
            <p className="mt-1 text-sm text-secondary">{t("plan.desc")}</p>
          </div>
          <div className="inline-flex rounded-xl border border-border bg-app p-1">
            {(["MONTHLY", "YEARLY"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setB("cycle", c)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${b.cycle === c ? "bg-accent text-accent-text" : "text-secondary hover:text-primary"}`}
              >
                {t(c === "MONTHLY" ? "plan.monthly" : "plan.yearly")}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p) => {
            const on = p.id === b.plan;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setB("plan", p.id)}
                aria-pressed={on}
                className={`flex flex-col rounded-2xl border p-4 text-start transition ${on ? "border-accent bg-accent/10 shadow-sm" : "border-border bg-app/50 hover:border-accent/50"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-black text-primary">
                    {t(`plan.${p.id}` as "plan.FREE")}
                  </span>
                  {on && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-black text-accent-text">
                      <Check size={10} /> {t("plan.current")}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-secondary">
                  {t(`plan.${p.id}.tag` as "plan.FREE.tag")}
                </p>
                <dl className="mt-3 space-y-1 text-sm">
                  {(
                    [
                      [t("plan.users"), limit(p.users, "", unl)],
                      [t("plan.offices"), limit(p.offices, "", unl)],
                      [t("plan.storage"), limit(p.storageGb, " GB", unl)],
                      [t("plan.tenants"), limit(p.tenants, "", unl)],
                      [t("plan.audit"), limit(p.auditDays, ` ${t("plan.days")}`, unl)],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <dt className="text-secondary">{k}</dt>
                      <dd className="font-bold text-primary">{v}</dd>
                    </div>
                  ))}
                </dl>
                {p.features.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-secondary">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-center gap-1.5">
                        <Check size={12} className="text-emerald-500" /> {featureLabel(f)}
                      </li>
                    ))}
                  </ul>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Usage */}
      <section className="space-y-4 rounded-2xl border border-border bg-app/40 p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
          <Layers size={18} className="text-accent" /> {t("plan.usage")}
        </h2>
        {usage ? (
          <div className="grid gap-5 md:grid-cols-2">
            <Meter label={t("plan.users")} used={usage.users} max={plan.users} />
            <Meter label={t("plan.offices")} used={usage.offices} max={plan.offices} />
          </div>
        ) : (
          <p className="text-sm text-secondary">{t("common.loading")}</p>
        )}
        <p className="text-xs text-secondary">{t("plan.usage.note")}</p>
      </section>

      {/* Tenants */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
              <Building2 size={18} className="text-accent" /> {t("plan.tenants.title")}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-secondary">{t("plan.tenants.desc")}</p>
          </div>
          <button
            type="button"
            disabled
            title={t("plan.soon")}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-app px-4 py-2 text-sm font-bold text-muted opacity-60"
          >
            <Plus size={16} /> {t("plan.tenants.add")} · {t("plan.soon")}
          </button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[520px] border-collapse text-start text-sm">
            <thead className="bg-app-soft/50 text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="p-3 text-start font-bold">{t("plan.tenants.name")}</th>
                <th className="p-3 text-start font-bold">{t("plan.users")}</th>
                <th className="p-3 text-start font-bold">{t("plan.title")}</th>
                <th className="p-3 text-start font-bold">{t("plan.tenants.status")}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-border">
                <td className="p-3 font-bold text-primary">{universityName}</td>
                <td className="p-3 text-secondary">{usage?.users ?? "—"}</td>
                <td className="p-3 text-secondary">{t(`plan.${plan.id}` as "plan.FREE")}</td>
                <td className="p-3">
                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-500">
                    {t("plan.tenants.active")}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Billing details */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
          <CreditCard size={18} className="text-accent" /> {t("plan.billing.title")}
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <label className="space-y-2">
            <span className={lab}>{t("plan.billing.name")}</span>
            <input
              className={field}
              maxLength={80}
              value={b.contactName}
              onChange={(e) => setB("contactName", e.target.value)}
            />
          </label>
          <label className="space-y-2">
            <span className={lab}>{t("plan.billing.email")}</span>
            <input
              type="email"
              className={field}
              maxLength={120}
              value={b.contactEmail}
              onChange={(e) => setB("contactEmail", e.target.value)}
            />
          </label>
          <label className="space-y-2">
            <span className={lab}>{t("plan.billing.address")}</span>
            <input
              className={field}
              maxLength={200}
              value={b.address}
              onChange={(e) => setB("address", e.target.value)}
            />
          </label>
          <label className="space-y-2">
            <span className={lab}>{t("plan.billing.tax")}</span>
            <input
              className={field}
              maxLength={40}
              value={b.taxId}
              onChange={(e) => setB("taxId", e.target.value)}
            />
          </label>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-border p-4 text-sm text-secondary">
          <FileText size={18} className="shrink-0 text-muted" /> {t("plan.invoices.empty")}
        </div>
      </section>
    </div>
  );
}
