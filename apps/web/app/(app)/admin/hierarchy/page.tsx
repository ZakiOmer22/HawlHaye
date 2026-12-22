"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { usePreferences, type TranslationKey } from "@/lib/preferences";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Network,
  UserCog,
  Users,
  UserX,
  Wrench,
} from "lucide-react";

type Row = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  supervisorId: string | null;
  coordinatorLinks: { coordinatorId: string }[];
};

const COORDINATOR_ROLES = ["FACULTY_COORDINATOR", "LABS_COORDINATOR"];

const COORD_ROLE_LABEL: Record<string, TranslationKey> = {
  FACULTY_COORDINATOR: "reporting.badge.faculty",
  LABS_COORDINATOR: "reporting.badge.labs",
};

const COORD_ROLE_TONE: Record<string, string> = {
  FACULTY_COORDINATOR: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  LABS_COORDINATOR: "border-violet-500/30 bg-violet-500/10 text-violet-400",
};

export default function ReportingLinesPage() {
  const { t } = usePreferences();
  const [users, setUsers] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ data: Row[] }>("/users");
      setUsers(res.data);
      setError(null);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 403
          ? t("reporting.error.forbidden")
          : t("reporting.error.load"),
      );
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
  }, []);

  const coordinators = useMemo(
    () => (users ?? []).filter((u) => COORDINATOR_ROLES.includes(u.role)),
    [users],
  );
  const facultyCoords = useMemo(
    () => coordinators.filter((c) => c.role === "FACULTY_COORDINATOR"),
    [coordinators],
  );
  const labsCoords = useMemo(
    () => coordinators.filter((c) => c.role === "LABS_COORDINATOR"),
    [coordinators],
  );
  const technicians = useMemo(
    () => (users ?? []).filter((u) => u.role === "LAB_TECHNICIAN"),
    [users],
  );
  const administrators = useMemo(
    () => (users ?? []).filter((u) => u.role === "ADMINISTRATOR"),
    [users],
  );

  const unassignedTechs = technicians.filter((u) => !u.supervisorId).length;
  const unassignedAdmins = administrators.filter((u) => u.coordinatorLinks.length === 0).length;

  async function save(id: string, body: Record<string, unknown>) {
    setBusy(id);
    setSaved(null);
    setError(null);
    try {
      await api(`/users/${id}/hierarchy`, { method: "PATCH", body: JSON.stringify(body) });
      setSaved(id);
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(null), 2500);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("reporting.error.save"));
    } finally {
      setBusy(null);
    }
  }

  const safeT = (k: TranslationKey | undefined, fallback: string): string => {
    if (!k) return fallback;
    const s = t(k);
    return s && s !== k ? s : fallback;
  };

  const coordRoleLabel = (role: string) => safeT(COORD_ROLE_LABEL[role], role);

  if (!users && !error) {
    return (
      <div className="w-full p-3 sm:p-5 md:p-8 space-y-4 sm:space-y-6 pb-12">
        <div className="h-28 rounded-2xl border border-border bg-panel animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-border bg-panel animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-2xl border border-border bg-panel animate-pulse" />
      </div>
    );
  }

  const noCoordinators = coordinators.length === 0;

  return (
    <div className="w-full p-3 sm:p-5 md:p-8 space-y-4 sm:space-y-6 pb-12">
      {/* Header */}
      <header className="rounded-2xl border border-border bg-gradient-to-br from-panel via-panel to-app p-4 sm:p-6 md:p-8 shadow-sm">
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.22em] text-accent truncate flex items-center gap-2">
            <Network size={14} /> {t("reporting.eyebrow")}
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl lg:text-3xl font-black text-primary leading-tight break-words">
            {t("reporting.title")}
          </h1>
          <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-secondary max-w-3xl">
            {t("reporting.subtitle")}
          </p>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-bold text-red-400"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {users && (
        <>
          {/* Stats */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label={t("reporting.stats.technicians")}
              value={technicians.length}
              hint={
                unassignedTechs > 0
                  ? t("reporting.stats.unassigned", { count: unassignedTechs })
                  : undefined
              }
              hintTone="warn"
              icon={Wrench}
            />
            <StatCard
              label={t("reporting.stats.coordinators")}
              value={coordinators.length}
              icon={UserCog}
              tone="accent"
            />
            <StatCard
              label={t("reporting.stats.admins")}
              value={administrators.length}
              hint={
                unassignedAdmins > 0
                  ? t("reporting.stats.unassigned", { count: unassignedAdmins })
                  : undefined
              }
              hintTone="warn"
              icon={Users}
            />
            <StatCard
              label={t("reporting.stats.total")}
              value={users.length}
              icon={Network}
              tone="neutral"
            />
          </section>

          {noCoordinators && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-400">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-bold">{t("reporting.noCoordinators.title")}</div>
                <p className="mt-0.5 text-xs text-secondary">
                  {t("reporting.noCoordinators.desc")}
                </p>
              </div>
            </div>
          )}

          {/* Lab Technicians */}
          <section className="space-y-3 rounded-2xl border border-border bg-panel p-4 sm:p-6 shadow-sm">
            <div>
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-primary">
                <Wrench size={18} className="text-accent" />
                {t("reporting.section.technicians.title")}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-secondary max-w-3xl">
                {t("reporting.section.technicians.desc")}
              </p>
            </div>

            {technicians.length === 0 ? (
              <EmptyState icon={Wrench} text={t("reporting.section.technicians.empty")} />
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {technicians.map((u) => {
                  const supervisor = coordinators.find((c) => c.id === u.supervisorId);
                  const unassigned = !u.supervisorId;
                  return (
                    <div
                      key={u.id}
                      className={`rounded-xl border p-4 transition ${
                        unassigned
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-border bg-app"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-primary">{u.fullName}</p>
                          <p className="mt-0.5 truncate text-xs text-muted">{u.email}</p>
                        </div>
                        {saved === u.id && (
                          <CheckCircle2
                            size={18}
                            className="shrink-0 text-emerald-500"
                            aria-label={t("reporting.success.saved")}
                          />
                        )}
                      </div>

                      <div className="mt-3">
                        <label
                          htmlFor={`sup-${u.id}`}
                          className="block text-[10px] font-bold uppercase tracking-wider text-muted"
                        >
                          {t("reporting.reportsTo")}
                        </label>
                        <select
                          id={`sup-${u.id}`}
                          aria-label={t("reporting.select.ariaLabel", { name: u.fullName })}
                          value={u.supervisorId ?? ""}
                          disabled={busy === u.id || noCoordinators}
                          onChange={(e) =>
                            void save(u.id, { supervisorId: e.target.value || null })
                          }
                          className="mt-1 w-full rounded-lg border border-border bg-panel px-3 py-2 text-sm text-primary outline-none transition focus:border-accent disabled:opacity-60"
                        >
                          <option value="">{t("reporting.select.noSupervisor")}</option>
                          {facultyCoords.length > 0 && (
                            <optgroup label={t("reporting.badge.faculty")}>
                              {facultyCoords.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.fullName}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {labsCoords.length > 0 && (
                            <optgroup label={t("reporting.badge.labs")}>
                              {labsCoords.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.fullName}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>

                        {supervisor ? (
                          <div className="mt-2 flex items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                COORD_ROLE_TONE[supervisor.role] ??
                                "border-border bg-panel text-secondary"
                              }`}
                            >
                              {coordRoleLabel(supervisor.role)}
                            </span>
                            <span className="text-xs text-secondary">{supervisor.fullName}</span>
                          </div>
                        ) : (
                          <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-400">
                            <UserX size={12} /> {t("reporting.unassigned")}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Administrators */}
          <section className="space-y-3 rounded-2xl border border-border bg-panel p-4 sm:p-6 shadow-sm">
            <div>
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-primary">
                <Users size={18} className="text-accent" />
                {t("reporting.section.admins.title")}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-secondary max-w-3xl">
                {t("reporting.section.admins.desc")}
              </p>
            </div>

            {administrators.length === 0 ? (
              <EmptyState icon={Users} text={t("reporting.section.admins.empty")} />
            ) : (
              <div className="space-y-3">
                {administrators.map((u) => {
                  const linked = new Set(u.coordinatorLinks.map((l) => l.coordinatorId));
                  const isBusy = busy === u.id;
                  return (
                    <div
                      key={u.id}
                      className={`rounded-xl border p-4 transition ${
                        linked.size === 0
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-border bg-app"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-primary">{u.fullName}</p>
                          <p className="mt-0.5 truncate text-xs text-muted">{u.email}</p>
                        </div>
                        {saved === u.id && (
                          <CheckCircle2
                            size={18}
                            className="shrink-0 text-emerald-500"
                            aria-label={t("reporting.success.saved")}
                          />
                        )}
                      </div>

                      <div className="mt-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                          {t("reporting.worksFor")}
                        </div>
                        {coordinators.length === 0 ? (
                          <p className="mt-1 text-xs text-muted">
                            {t("reporting.noCoordinators.short")}
                          </p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {coordinators.map((c) => {
                              const on = linked.has(c.id);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  disabled={isBusy}
                                  aria-pressed={on}
                                  onClick={() => {
                                    const next = new Set(linked);
                                    if (on) next.delete(c.id);
                                    else next.add(c.id);
                                    void save(u.id, { coordinatorIds: [...next] });
                                  }}
                                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                                    on
                                      ? "border-accent bg-accent text-accent-text"
                                      : "border-border bg-panel text-secondary hover:text-primary"
                                  }`}
                                >
                                  <span>{c.fullName}</span>
                                  <span
                                    className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                                      on
                                        ? "bg-black/10"
                                        : COORD_ROLE_TONE[c.role] ??
                                          "border-border bg-app text-muted"
                                    }`}
                                  >
                                    {coordRoleLabel(c.role)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {linked.size === 0 && coordinators.length > 0 && (
                          <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-400">
                            <UserX size={12} /> {t("reporting.unassigned")}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Legend */}
          <section className="rounded-2xl border border-border bg-panel p-4 sm:p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-primary">
              <Info size={18} className="text-accent" />
              {t("reporting.legend.title")}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-secondary max-w-3xl">
              {t("reporting.legend.desc")}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <LegendItem
                role={t("reporting.legend.technician.role")}
                text={t("reporting.legend.technician")}
                tone="text-blue-400"
              />
              <LegendItem
                role={t("reporting.legend.coordinator.role")}
                text={t("reporting.legend.coordinator")}
                tone="text-violet-400"
              />
              <LegendItem
                role={t("reporting.legend.admin.role")}
                text={t("reporting.legend.admin")}
                tone="text-amber-400"
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  hintTone,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  hintTone?: "warn";
  icon: React.ElementType;
  tone?: "accent" | "neutral";
}) {
  const valueTone =
    tone === "accent" ? "text-accent" : tone === "neutral" ? "text-primary" : "text-primary";
  const iconTone = tone === "accent" ? "text-accent" : "text-muted";
  return (
    <div className="rounded-xl border border-border bg-panel p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</div>
        <Icon size={14} className={iconTone} />
      </div>
      <div className={`mt-1 text-2xl font-black ${valueTone}`}>{value}</div>
      {hint && (
        <div
          className={`mt-0.5 text-[11px] font-bold ${
            hintTone === "warn" ? "text-amber-400" : "text-secondary"
          }`}
        >
          {hint}
        </div>
      )}
    </div>
  );
}

function EmptyState({ icon: Icon, text }: { icon: React.ElementType; text: string }) {
  return (
    <div className="rounded-xl border border-border bg-app p-6 text-center">
      <Icon size={22} className="mx-auto text-muted" />
      <p className="mt-2 text-sm text-secondary">{text}</p>
    </div>
  );
}

function LegendItem({ role, text, tone }: { role: string; text: string; tone: string }) {
  return (
    <div className="rounded-xl border border-border bg-app p-3">
      <div className={`text-[10px] font-bold uppercase tracking-wider ${tone}`}>{role}</div>
      <p className="mt-1 text-xs text-secondary">{text}</p>
    </div>
  );
}
