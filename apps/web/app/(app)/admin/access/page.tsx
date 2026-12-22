"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { usePreferences, type TranslationKey } from "@/lib/preferences";
import { AlertCircle, Info, Loader2, Lock, RotateCcw, ShieldCheck, ToggleRight } from "lucide-react";

type Snapshot = {
  roles: { role: string; label: string }[];
  permissions: {
    key: string;
    group: string;
    label: string;
    locked: boolean;
    byRole: Record<string, { allowed: boolean; default: boolean }>;
  }[];
  features: { key: string; label: string; enabled: boolean }[];
};

const PERMISSION_KEY: Record<string, TranslationKey> = {
  "users.list": "access.perm.users.list",
  "users.invite": "access.perm.users.invite",
  "users.edit": "access.perm.users.edit",
  "users.deactivate": "access.perm.users.deactivate",
  "users.unlock": "access.perm.users.unlock",
  "users.hierarchy": "access.perm.users.hierarchy",
  "users.resetlink": "access.perm.users.resetlink",
  "offices.manage": "access.perm.offices.manage",
  "categories.manage": "access.perm.categories.manage",
  "categories.archive": "access.perm.categories.archive",
  "tasks.create": "access.perm.tasks.create",
  "tasks.edit": "access.perm.tasks.edit",
  "tasks.assign": "access.perm.tasks.assign",
  "tasks.delete": "access.perm.tasks.delete",
  "dailyreports.submit": "access.perm.dailyreports.submit",
  "dailyreports.review": "access.perm.dailyreports.review",
  "reports.view": "access.perm.reports.view",
  "reports.detail": "access.perm.reports.detail",
  "reports.leadership": "access.perm.reports.leadership",
  "reports.full": "access.perm.reports.full",
  "audit.view": "access.perm.audit.view",
  "audit.verify": "access.perm.audit.verify",
  "org.manage": "access.perm.org.manage",
  "billing.manage": "access.perm.billing.manage",
  "access.manage": "access.perm.access.manage",
};

const FEATURE_KEY: Record<string, TranslationKey> = {
  tasks: "access.feature.tasks",
  reports: "access.feature.reports",
  daily_reports: "access.feature.dailyReports",
  tickets: "access.feature.tickets",
  audit: "access.feature.audit",
};

const GROUP_KEY: Record<string, { title: TranslationKey; desc: TranslationKey }> = {
  People: { title: "access.group.people", desc: "access.group.people.desc" },
  Offices: { title: "access.group.offices", desc: "access.group.offices.desc" },
  Categories: { title: "access.group.categories", desc: "access.group.categories.desc" },
  Tasks: { title: "access.group.tasks", desc: "access.group.tasks.desc" },
  Reports: { title: "access.group.reports", desc: "access.group.reports.desc" },
  System: { title: "access.group.system", desc: "access.group.system.desc" },
};

function Switch({
  on,
  disabled,
  onChange,
  label,
}: {
  on: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full border transition disabled:opacity-50 ${
        on ? "bg-accent border-accent" : "bg-app border-border"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${
          on ? "left-[1.5rem] bg-accent-text" : "left-0.5 bg-muted"
        }`}
      />
    </button>
  );
}

export default function AccessPage() {
  const { t } = usePreferences();
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [role, setRole] = useState("OFFICE_ADMIN");

  const load = useCallback(async () => {
    try {
      const res = await api<{ data: Snapshot }>("/admin/access");
      setData(res.data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("access.error.load"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (data && !data.roles.some((r) => r.role === role)) {
      setRole(data.roles[0]?.role ?? "");
    }
  }, [data, role]);

  async function change(id: string, path: string, method: string, body?: unknown) {
    setBusy(id);
    try {
      const res = await api<{ data: Snapshot }>(`/admin/access${path}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      setData(res.data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("access.error.save"));
    } finally {
      setBusy(null);
    }
  }

  const groups = useMemo(
    () => (data ? Array.from(new Set(data.permissions.map((p) => p.group))) : []),
    [data],
  );

  if (!data) {
    return (
      <div className="w-full p-4 md:p-8">
        {error ? (
          <p className="flex items-center gap-2 text-sm text-red-500">
            <AlertCircle size={16} /> {error}
          </p>
        ) : (
          <Loader2 className="animate-spin text-accent" />
        )}
      </div>
    );
  }

  const safeT = (k: TranslationKey | undefined, fallback: string): string => {
    if (!k) return fallback;
    const s = t(k);
    return s && s !== k ? s : fallback;
  };

  const permTitle = (p: { key: string; label: string }) =>
    safeT(PERMISSION_KEY[p.key], p.label ?? p.key);
  const featureTitle = (f: { key: string; label: string }) =>
    safeT(FEATURE_KEY[f.key], f.label ?? f.key);
  const groupTitle = (g: string) => safeT(GROUP_KEY[g]?.title, g);
  const groupDesc = (g: string) => (GROUP_KEY[g]?.desc ? t(GROUP_KEY[g]!.desc) : "");

  const changedAny =
    data.permissions.some((p) => Object.values(p.byRole).some((c) => c.allowed !== c.default)) ||
    data.features.some((f) => !f.enabled);
  const roleLabel = data.roles.find((r) => r.role === role)?.label ?? role;
  const roleChanges = data.permissions.filter(
    (p) => p.byRole[role]?.allowed !== p.byRole[role]?.default,
  ).length;
  const allowedCount = data.permissions.filter((p) => p.byRole[role]?.allowed).length;

  const summaryText =
    roleChanges > 0
      ? t("access.roles.summary.changed", {
          role: roleLabel,
          count: allowedCount,
          total: data.permissions.length,
          changed: roleChanges,
        })
      : t("access.roles.summary.default", {
          role: roleLabel,
          count: allowedCount,
          total: data.permissions.length,
        });

  return (
    <div className="w-full p-3 sm:p-5 md:p-8 pb-12">
      <header className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border bg-gradient-to-br from-panel via-panel to-app p-4 sm:p-6 md:p-8 shadow-sm">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.22em] text-accent truncate flex items-center gap-2">
            <ShieldCheck size={14} /> {t("access.eyebrow")}
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl lg:text-3xl font-black text-primary leading-tight break-words">
            {t("access.title")}
          </h1>
          <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-secondary max-w-4xl">
            {t("access.subtitle")}
          </p>
        </div>
        <button
          type="button"
          disabled={!changedAny || busy !== null}
          onClick={() => {
            if (confirm(t("access.reset.confirm")))
              void change("reset", "/reset", "POST");
          }}
          className="flex items-center gap-2 rounded-xl border border-border bg-panel px-4 py-2.5 text-sm font-bold text-primary transition hover:bg-app disabled:opacity-40"
        >
          <RotateCcw size={14} /> {t("access.reset")}
        </button>
      </header>

      {error && (
        <p className="mt-4 sm:mt-6 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
          <AlertCircle size={16} /> {error}
        </p>
      )}

      {/* Full-width two-column layout on xl+; stacked on smaller screens */}
      <div className="mt-4 sm:mt-6 grid grid-cols-1 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)] gap-4 sm:gap-6 items-start">
        {/* STEP 1: features — whole-system toggles (sidebar on xl) */}
        <section className="space-y-4 rounded-2xl border border-border bg-panel p-4 sm:p-6 shadow-sm xl:sticky xl:top-24">
          <div>
            <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-primary">
              <ToggleRight size={20} className="text-accent" /> {t("access.modules.title")}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-secondary">
              {t("access.modules.desc")}
            </p>
          </div>
          <div className="grid gap-3 grid-cols-1">
            {data.features.map((f) => {
              const label = featureTitle(f);
              return (
                <div
                  key={f.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-app p-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-primary">{label}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted">{f.key}</div>
                    <div className="mt-1 text-xs text-secondary">
                      {f.enabled ? t("access.modules.on") : t("access.modules.off")}
                    </div>
                  </div>
                  <Switch
                    on={f.enabled}
                    disabled={busy !== null}
                    label={label}
                    onChange={(v) =>
                      void change(`f:${f.key}`, "/features", "PUT", { key: f.key, enabled: v })
                    }
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* STEP 2: role permissions (main column on xl) */}
        <section className="space-y-4 rounded-2xl border border-border bg-panel p-4 sm:p-6 shadow-sm min-w-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-primary">
              {t("access.roles.title")}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-secondary">
              {t("access.roles.desc")}
            </p>
          </div>

          <div
            className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            role="tablist"
            aria-label={t("access.roles.title")}
          >
            {data.roles.map((r) => {
              const active = r.role === role;
              return (
                <button
                  key={r.role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRole(r.role)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold whitespace-nowrap transition ${
                    active
                      ? "border-accent bg-accent text-accent-text"
                      : "border-border bg-app text-secondary hover:text-primary"
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>

          <p className="flex items-start gap-2 text-sm text-secondary">
            <Info size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>{summaryText}</span>
          </p>

          {groups.map((g) => (
            <div key={g} className="space-y-3">
              <div className="pt-2">
                <div className="text-sm font-bold text-accent">{groupTitle(g)}</div>
                {groupDesc(g) && (
                  <div className="mt-0.5 text-xs text-secondary">{groupDesc(g)}</div>
                )}
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {data.permissions
                  .filter((p) => p.group === g)
                  .map((p) => {
                    const c = p.byRole[role] ?? { allowed: false, default: false };
                    const locked = p.locked && role === "ADMINISTRATOR";
                    const changed = c.allowed !== c.default;
                    const title = permTitle(p);
                    return (
                      <div
                        key={p.key}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                          changed ? "border-accent/50 bg-accent/5" : "border-border bg-app"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-primary">{title}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-muted">{p.key}</span>
                            {changed && (
                              <span className="rounded-md border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">
                                {t("access.roles.changed")}
                              </span>
                            )}
                            {locked && (
                              <span className="rounded-md border border-border bg-panel px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-secondary">
                                {t("access.roles.locked")}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-xs text-secondary">
                            {c.allowed
                              ? t("access.roles.can", { role: roleLabel })
                              : t("access.roles.cannot", { role: roleLabel })}
                          </div>
                        </div>
                        {locked ? (
                          <Lock
                            size={18}
                            className="shrink-0 text-accent"
                            aria-label={t("access.roles.locked")}
                          />
                        ) : (
                          <Switch
                            on={c.allowed}
                            disabled={busy !== null}
                            label={`${roleLabel}: ${title}`}
                            onChange={(v) =>
                              void change(`${role}:${p.key}`, "/permissions", "PUT", {
                                role,
                                permission: p.key,
                                allowed: v,
                              })
                            }
                          />
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
