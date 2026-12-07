"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Loader2,
  Download,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Info,
  Palette,
  ChevronDown,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { usePreferences } from "@/lib/preferences";
import type { TranslationKey } from "@/lib/i18n";
import {
  AdminPage,
  Banner,
  Card,
  Tabs,
  btnGhost,
  btnPrimary,
  inputCls,
} from "@/components/admin/AdminUi";
import { ReportDesigner } from "@/components/admin/ReportDesigner";
import { DEFAULT_STYLE } from "@/components/admin/reportTypes";
import type { ReportStyle, Template } from "@/components/admin/reportTypes";

type Area = { id: string; label: string };
type Status = "PASS" | "FAIL" | "WARN" | "INFO" | "SKIP";
type Result = {
  area: string;
  name: string;
  status: Status;
  detail: string;
  why?: string;
  fix?: string;
};
type RunSummary = {
  id: string;
  status: "running" | "done" | "failed";
  startedAt: string;
  title: string;
  areas: string[];
  counts: { pass: number; fail: number; warn: number; info: number };
};
type RunDetail = RunSummary & { log: string[]; results: Result[] };

const CHIP: Record<Status, string> = {
  PASS: "bg-green-600 text-white",
  FAIL: "bg-red-600 text-white",
  WARN: "bg-amber-600 text-white",
  INFO: "bg-blue-600 text-white",
  SKIP: "bg-slate-500 text-white",
};
const ORDER: Status[] = ["FAIL", "WARN", "INFO", "PASS", "SKIP"];
type Tab = "run" | "design" | "history";
type Filter = "all" | "problems" | "passed";

export function SecurityPanel() {
  const { t } = usePreferences();
  const [tab, setTab] = useState<Tab>("run");
  const [areas, setAreas] = useState<Area[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("Security Check-up Report");
  const [organization, setOrganization] = useState("HAWLHAYE");
  const [preparedBy, setPreparedBy] = useState("");
  const [notes, setNotes] = useState("");
  const [style, setStyle] = useState<ReportStyle>(DEFAULT_STYLE);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [current, setCurrent] = useState<RunDetail | null>(null);
  const [starting, setStarting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [dlTemplate, setDlTemplate] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const logRef = useRef<HTMLPreElement>(null);

  const tr = (key: string, fallback: string) => {
    const v = t(key as TranslationKey);
    return v === key ? fallback : v;
  };
  const areaLabel = (id: string, label?: string) => tr(`sec.area.${id}`, label ?? id);

  const loadRuns = useCallback(async () => {
    try {
      setRuns((await api<{ data: RunSummary[] }>("/admin/security/scans")).data);
    } catch {
      /* non-fatal */
    }
  }, []);
  const loadTemplates = useCallback(async () => {
    try {
      setTemplates((await api<{ data: Template[] }>("/admin/security/templates")).data);
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const r = await api<{ data: Area[] }>("/admin/security/areas");
        setAreas(r.data);
        setSelected(new Set(r.data.map((a) => a.id)));
      } catch (e) {
        setMsg({ kind: "error", text: e instanceof ApiError ? e.message : t("sec.err.load") });
      }
    })();
    void loadRuns();
    void loadTemplates();
  }, []);

  const open = useCallback(
    async (id: string) => {
      try {
        const r = await api<{ data: RunDetail }>(`/admin/security/scans/${id}`);
        setCurrent(r.data);
        return r.data;
      } catch (e) {
        setMsg({ kind: "error", text: e instanceof ApiError ? e.message : t("sec.err.run") });
        return null;
      }
    },
    [t],
  );

  useEffect(() => {
    if (!current || current.status !== "running") return;
    const timer = setInterval(async () => {
      const d = await open(current.id);
      if (d && d.status !== "running") void loadRuns();
    }, 1200);
    return () => clearInterval(timer);
  }, [current, open, loadRuns]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [current?.log.length]);

  async function start() {
    setMsg(null);
    setStarting(true);
    try {
      const r = await api<{ data: { id: string } }>("/admin/security/scans", {
        method: "POST",
        body: JSON.stringify({
          areas: [...selected],
          title,
          organization,
          preparedBy,
          notes,
          style,
        }),
      });
      setFilter("all");
      setDlTemplate("");
      await open(r.data.id);
      void loadRuns();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : t("sec.err.start") });
    } finally {
      setStarting(false);
    }
  }

  async function download(id: string, templateIdParam = "") {
    const q = templateIdParam ? `?templateId=${encodeURIComponent(templateIdParam)}` : "";
    const ok = await downloadFile(
      `/admin/security/scans/${id}/report.docx${q}`,
      "HAWLHAYE-security-report.docx",
    );
    if (!ok) setMsg({ kind: "error", text: t("sec.err.report") });
  }

  const running = current?.status === "running";
  const statusLabel = (s: RunSummary["status"]) => t(`sec.status.${s}` as TranslationKey);

  const verdict = useMemo(() => {
    if (!current || current.status === "running") return null;
    const { fail, warn, pass } = current.counts;
    const total = pass + fail + warn;
    const score = total ? Math.round((pass / total) * 100) : 100;
    if (current.status === "failed") return { level: "bad" as const, score };
    return {
      level: fail > 0 ? ("bad" as const) : warn > 0 ? ("warn" as const) : ("good" as const),
      score,
    };
  }, [current]);

  const grouped = useMemo(() => {
    if (!current) return [];
    const shown = current.results.filter((r) =>
      filter === "all"
        ? true
        : filter === "problems"
          ? r.status === "FAIL" || r.status === "WARN" || r.status === "INFO"
          : r.status === "PASS",
    );
    const by = new Map<string, Result[]>();
    for (const r of shown) by.set(r.area, [...(by.get(r.area) ?? []), r]);
    return [...by.entries()].map(([area, rows]) => ({
      area,
      rows: [...rows].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)),
    }));
  }, [current, filter]);

  const VerdictIcon =
    verdict?.level === "good" ? ShieldCheck : verdict?.level === "warn" ? ShieldAlert : ShieldX;
  const verdictCls =
    verdict?.level === "good"
      ? "border-green-500/40 bg-green-500/10 text-green-500"
      : verdict?.level === "warn"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
        : "border-red-500/40 bg-red-500/10 text-red-500";

  return (
    <AdminPage
      eyebrow={t("sec.eyebrow")}
      title={t("sec.title")}
      subtitle={t("sec.subtitle")}
      actions={
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "run", label: t("sec.tab.run") },
            { id: "design", label: t("sec.tab.design") },
            { id: "history", label: t("sec.tab.history") },
          ]}
        />
      }
    >
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      {tab === "run" && (
        <>
          <Card
            title={t("sec.step1")}
            icon={<ShieldCheck size={18} className="text-accent" />}
            right={
              <span className="flex gap-3 text-xs font-bold text-accent">
                <button onClick={() => setSelected(new Set(areas.map((a) => a.id)))}>
                  {t("sec.selectAll")}
                </button>
                <button onClick={() => setSelected(new Set())}>{t("sec.selectNone")}</button>
              </span>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {areas.map((a) => {
                const on = selected.has(a.id);
                return (
                  <label
                    key={a.id}
                    className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${on ? "border-accent bg-accent/10" : "border-border bg-panel-hover"}`}
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={on}
                      onChange={(e) => {
                        const n = new Set(selected);
                        if (e.target.checked) n.add(a.id);
                        else n.delete(a.id);
                        setSelected(n);
                      }}
                    />
                    <span>
                      <span className="block text-sm font-black text-primary">
                        {areaLabel(a.id, a.label)}
                      </span>
                      <span className="block text-xs text-secondary">
                        {tr(`sec.areaHelp.${a.id}`, "")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </Card>

          <Card title={t("sec.step2")}>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="text-xs font-bold text-secondary">
                {t("sec.field.title")}
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  className={inputCls}
                />
              </label>
              <label className="text-xs font-bold text-secondary">
                {t("sec.field.org")}
                <input
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  maxLength={120}
                  className={inputCls}
                />
              </label>
              <label className="text-xs font-bold text-secondary">
                {t("sec.field.preparedBy")}
                <input
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  maxLength={120}
                  className={inputCls}
                />
              </label>
            </div>
            <label className="block text-xs font-bold text-secondary">
              {t("sec.field.notes")}
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={4000}
                className={inputCls}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-panel-hover p-3">
              <Palette size={16} className="text-accent" />
              <span className="flex-1 text-sm text-primary">
                {t("sec.reportLook")}:{" "}
                <b>
                  {templates.find((x) => x.id === templateId)?.name ?? t("sec.template.default")}
                </b>
              </span>
              <select
                value={templateId}
                className={`${inputCls} mt-0 w-auto`}
                aria-label={t("sec.field.template")}
                onChange={(e) => {
                  const id = e.target.value;
                  setTemplateId(id);
                  const f = templates.find((x) => x.id === id);
                  setStyle(f ? f.style : DEFAULT_STYLE);
                }}
              >
                <option value="">{t("sec.template.default")}</option>
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <button onClick={() => setTab("design")} className={btnGhost}>
                {t("sec.customize")}
              </button>
            </div>
          </Card>

          <Card title={t("sec.step3")}>
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={() => void start()}
                disabled={starting || running || selected.size === 0}
                className={`${btnPrimary} px-8 py-3 text-base`}
              >
                {starting || running ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Play size={18} />
                )}
                {running ? t("sec.run.running") : t("sec.run.start")}
              </button>
              <p className="flex max-w-xl items-start gap-1 text-xs text-secondary">
                <Info size={12} className="mt-0.5 shrink-0" /> {t("sec.run.note")}
              </p>
            </div>
          </Card>

          {current && (
            <Card
              title={current.title}
              right={
                current.status !== "running" && (
                  <span className="flex flex-wrap items-center gap-2">
                    <select
                      value={dlTemplate}
                      onChange={(e) => setDlTemplate(e.target.value)}
                      className={`${inputCls} mt-0 w-auto`}
                      aria-label={t("sec.field.template")}
                    >
                      <option value="">{t("sec.asRun")}</option>
                      {templates.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => void download(current.id, dlTemplate)}
                      className={btnPrimary}
                    >
                      <Download size={16} /> {t("sec.download")}
                    </button>
                  </span>
                )
              }
            >
              {running && (
                <div
                  className="flex items-center gap-3 rounded-xl border border-border bg-panel-hover p-4 text-sm text-primary"
                  role="status"
                >
                  <Loader2 className="animate-spin text-accent" size={20} />
                  {t("sec.checking", { n: current.log.filter((l) => l.startsWith("[")).length })}
                </div>
              )}
              {verdict && (
                <div
                  className={`flex flex-wrap items-center gap-4 rounded-2xl border p-5 ${verdictCls}`}
                >
                  <VerdictIcon size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xl font-black">
                      {t(`sec.verdict.${verdict.level}` as TranslationKey)}
                    </p>
                    <p className="text-sm text-secondary">
                      {t(`sec.verdict.${verdict.level}.text` as TranslationKey, {
                        fail: current.counts.fail,
                        warn: current.counts.warn,
                      })}
                    </p>
                  </div>
                  <p className="text-4xl font-black">{verdict.score}%</p>
                </div>
              )}
              {current.results.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={t("sec.filter")}>
                    {(["all", "problems", "passed"] as Filter[]).map((f) => (
                      <button
                        key={f}
                        onClick={() => setFilter(f)}
                        aria-pressed={filter === f}
                        className={`rounded-full px-4 py-1.5 text-xs font-bold ${filter === f ? "bg-accent text-black" : "border border-border text-secondary"}`}
                      >
                        {t(`sec.filter.${f}` as TranslationKey)} (
                        {f === "all"
                          ? current.results.length
                          : f === "passed"
                            ? current.counts.pass
                            : current.counts.fail + current.counts.warn + current.counts.info}
                        )
                      </button>
                    ))}
                  </div>
                  <div className="space-y-3">
                    {grouped.map(({ area, rows }) => (
                      <details
                        key={area}
                        open={rows.some((r) => r.status !== "PASS") || filter === "passed"}
                        className="rounded-xl border border-border bg-panel-hover"
                      >
                        <summary className="flex cursor-pointer items-center justify-between gap-2 p-3 text-sm font-black text-primary">
                          <span>{areaLabel(area)}</span>
                          <span className="flex items-center gap-2 text-xs font-bold text-secondary">
                            {rows.filter((r) => r.status === "FAIL").length > 0 && (
                              <span className="rounded bg-red-600 px-2 py-0.5 text-white">
                                {rows.filter((r) => r.status === "FAIL").length}
                              </span>
                            )}
                            {rows.filter((r) => r.status === "WARN").length > 0 && (
                              <span className="rounded bg-amber-600 px-2 py-0.5 text-white">
                                {rows.filter((r) => r.status === "WARN").length}
                              </span>
                            )}
                            {rows.length} <ChevronDown size={14} />
                          </span>
                        </summary>
                        <ul className="divide-y divide-border border-t border-border">
                          {rows.map((r, i) => (
                            <li key={i} className="p-3">
                              <div className="flex flex-wrap items-start gap-3">
                                <span
                                  className={`mt-0.5 rounded px-2 py-0.5 text-[11px] font-black ${CHIP[r.status]}`}
                                >
                                  {r.status}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="break-words text-sm font-bold text-primary">
                                    {r.name}
                                  </p>
                                  {r.detail && (
                                    <p className="break-words text-xs text-secondary">{r.detail}</p>
                                  )}
                                  {(r.why || r.fix) && (
                                    <div className="mt-2 space-y-1 rounded-lg border border-border bg-panel p-3 text-xs">
                                      {r.why && (
                                        <p>
                                          <b className="text-primary">{t("sec.whatItMeans")}:</b>{" "}
                                          <span className="text-secondary">{r.why}</span>
                                        </p>
                                      )}
                                      {r.fix && (
                                        <p>
                                          <b className="text-primary">{t("sec.howToFix")}:</b>{" "}
                                          <span className="text-secondary">{r.fix}</span>
                                        </p>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ))}
                  </div>
                </>
              )}
              <details
                className="rounded-xl border border-border bg-panel-hover p-3"
                open={running}
              >
                <summary className="cursor-pointer text-sm font-bold text-secondary">
                  {t("sec.technical")}
                </summary>
                <pre
                  ref={logRef}
                  aria-label={t("sec.log")}
                  dir="ltr"
                  className="mt-2 max-h-56 overflow-auto rounded-xl bg-black/80 p-3 text-[11px] leading-5 text-green-300"
                >
                  {current.log.join("\n") || t("sec.starting")}
                </pre>
              </details>
            </Card>
          )}
        </>
      )}

      {tab === "design" && (
        <ReportDesigner
          style={style}
          setStyle={setStyle}
          templates={templates}
          templateId={templateId}
          onTemplateChange={setTemplateId}
          onReload={loadTemplates}
          onMessage={(kind, text) => setMsg({ kind, text })}
        />
      )}

      {tab === "history" && (
        <Card title={t("sec.history.title")}>
          {runs.length === 0 ? (
            <p className="text-sm text-secondary">{t("sec.history.empty")}</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="font-bold text-primary">{r.title}</span>
                  <span className="text-secondary">
                    {new Date(r.startedAt).toLocaleString()} · {statusLabel(r.status)} ·{" "}
                    {t("sec.history.counts", { fail: r.counts.fail, warn: r.counts.warn })}
                  </span>
                  <span className="flex gap-3">
                    <button
                      onClick={() => {
                        setTab("run");
                        void open(r.id);
                      }}
                      className="font-bold text-accent"
                    >
                      {t("sec.history.open")}
                    </button>
                    {r.status === "done" && (
                      <button
                        onClick={() => void download(r.id)}
                        className="font-bold text-secondary"
                        aria-label={t("sec.download")}
                      >
                        <Download size={14} />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </AdminPage>
  );
}
