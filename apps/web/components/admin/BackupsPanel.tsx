"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DatabaseBackup,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  LockOpen,
  Clock,
  FolderOpen,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { usePreferences } from "@/lib/preferences";
import type { TranslationKey } from "@/lib/i18n";
import { AdminPage, Banner, Card, btnGhost, btnPrimary } from "@/components/admin/AdminUi";

type BackupFile = {
  name: string;
  day: string;
  kind: "database" | "uploads";
  sizeBytes: number;
  modifiedAt: string;
  encrypted: boolean;
  source: "app" | "server";
};
type Backups = {
  dir: string;
  files: BackupFile[];
  newestDatabase: BackupFile | null;
  newestUploads: BackupFile | null;
  ageHours: number | null;
  status: "ok" | "stale" | "none";
  encryptionConfigured: boolean;
  nextRun: string | null;
  logTail: string[];
};
type Check = { ok: boolean; detail: string };

const fmtSize = (b: number) =>
  b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;

export function BackupsPanel() {
  const { t } = usePreferences();
  const [data, setData] = useState<Backups | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<Record<string, Check | "busy">>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api<{ data: Backups }>("/admin/security/backups")).data);
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : t("bak.err.load") });
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, []);

  async function backupNow() {
    setRunning(true);
    setMsg(null);
    try {
      const r = await api<{ data: Backups }>("/admin/security/backups", {
        method: "POST",
        body: "{}",
      });
      setData(r.data);
      setMsg({ kind: "ok", text: t("bak.done") });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : t("bak.err.run") });
    } finally {
      setRunning(false);
    }
  }

  async function check(f: BackupFile) {
    const k = f.day + f.name;
    setChecks((c) => ({ ...c, [k]: "busy" }));
    try {
      const r = await api<{ data: Check }>("/admin/security/backups/verify", {
        method: "POST",
        body: JSON.stringify({ day: f.day, name: f.name }),
      });
      setChecks((c) => ({ ...c, [k]: r.data }));
    } catch (e) {
      setChecks((c) => ({
        ...c,
        [k]: { ok: false, detail: e instanceof ApiError ? e.message : t("bak.err.check") },
      }));
    }
  }

  async function get(f: BackupFile) {
    const ok = await downloadFile(
      `/admin/security/backups/${f.day}/${encodeURIComponent(f.name)}/download`,
      f.name,
    );
    if (!ok) setMsg({ kind: "error", text: t("bak.err.download") });
  }

  const ok = data?.status === "ok";
  const title = !data
    ? t("common.loading")
    : data.status === "ok"
      ? t("bak.status.ok", { hours: data.ageHours ?? 0 })
      : data.status === "stale"
        ? t("bak.status.stale", { hours: data.ageHours ?? 0 })
        : t("bak.status.none");

  return (
    <AdminPage
      eyebrow={t("sec.eyebrow")}
      title={t("bak.title")}
      subtitle={t("bak.subtitle")}
      actions={
        <button onClick={() => void load()} disabled={loading} className={btnGhost}>
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> {t("common.refresh")}
        </button>
      }
    >
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      <Card>
        <div className="flex flex-wrap items-center gap-4">
          {ok ? (
            <CheckCircle2 size={40} className="text-green-500" />
          ) : (
            <AlertCircle size={40} className="text-amber-500" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xl font-black text-primary">{title}</p>
            <p className="text-sm text-secondary">{t("bak.hero.text")}</p>
          </div>
          <button
            onClick={() => void backupNow()}
            disabled={running || !data}
            className={`${btnPrimary} px-8 py-3 text-base`}
          >
            {running ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <DatabaseBackup size={18} />
            )}
            {running ? t("bak.running") : t("bak.now")}
          </button>
        </div>
        {data && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-panel-hover p-4">
              <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-accent">
                {data.encryptionConfigured ? <Lock size={14} /> : <LockOpen size={14} />}{" "}
                {t("bak.card.encryption")}
              </p>
              <p className="mt-1 text-sm font-bold text-primary">
                {data.encryptionConfigured ? t("bak.enc.on") : t("bak.enc.off")}
              </p>
              {!data.encryptionConfigured && (
                <p className="text-xs text-secondary">{t("bak.enc.help")}</p>
              )}
            </div>
            <div className="rounded-xl border border-border bg-panel-hover p-4">
              <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-accent">
                <Clock size={14} /> {t("bak.card.schedule")}
              </p>
              <p className="mt-1 text-sm font-bold text-primary">{t("bak.schedule.value")}</p>
              <p className="text-xs text-secondary">
                {data.nextRun
                  ? t("bak.schedule.next", { when: new Date(data.nextRun).toLocaleString() })
                  : t("bak.schedule.help")}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-panel-hover p-4">
              <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-accent">
                <FolderOpen size={14} /> {t("bak.card.where")}
              </p>
              <p dir="ltr" className="mt-1 break-all text-xs font-bold text-primary">
                {data.dir}
              </p>
              <p className="text-xs text-secondary">{t("bak.where.help")}</p>
            </div>
          </div>
        )}
      </Card>

      <Card title={t("bak.files")} icon={<DatabaseBackup size={18} className="text-accent" />}>
        {data && data.files.length === 0 ? (
          <p className="text-sm text-secondary">{t("bak.empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {data?.files.map((f) => {
              const k = f.day + f.name;
              const c = checks[k];
              return (
                <li key={k} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span dir="ltr" className="block break-all text-sm font-bold text-primary">
                        {f.name}
                      </span>
                      <span className="text-xs text-secondary">
                        {t(`bak.kind.${f.kind}` as TranslationKey)} · {fmtSize(f.sizeBytes)} ·{" "}
                        {new Date(f.modifiedAt).toLocaleString()} ·{" "}
                        {f.encrypted ? t("bak.encrypted") : t("bak.plain")} ·{" "}
                        {t(`bak.source.${f.source}` as TranslationKey)}
                      </span>
                    </span>
                    <button
                      onClick={() => void check(f)}
                      disabled={c === "busy"}
                      className={btnGhost}
                    >
                      {c === "busy" ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <ShieldCheck size={14} />
                      )}{" "}
                      {t("bak.check")}
                    </button>
                    <button onClick={() => void get(f)} className={btnGhost}>
                      <Download size={14} /> {t("bak.download")}
                    </button>
                  </div>
                  {c && c !== "busy" && (
                    <p
                      className={`rounded-lg border px-3 py-2 text-xs font-bold ${c.ok ? "border-green-500/40 bg-green-500/10 text-green-500" : "border-red-500/40 bg-red-500/10 text-red-500"}`}
                    >
                      {c.ok ? t("bak.check.ok") : t("bak.check.bad")}:{" "}
                      <span className="font-normal">{c.detail}</span>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {data && data.logTail.length > 0 && (
          <details className="rounded-xl border border-border bg-panel-hover p-3">
            <summary className="cursor-pointer text-sm font-bold text-secondary">
              {t("bak.log")}
            </summary>
            <pre
              dir="ltr"
              className="mt-2 max-h-40 overflow-auto rounded-xl bg-black/80 p-3 text-[11px] text-green-300"
            >
              {data.logTail.join("\n")}
            </pre>
          </details>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("bak.how.title")} icon={<ShieldCheck size={18} className="text-accent" />}>
          <ol className="list-decimal space-y-2 ps-5 text-sm text-secondary">
            <li>{t("bak.how.1")}</li>
            <li>{t("bak.how.2")}</li>
            <li>{t("bak.how.3")}</li>
            <li>{t("bak.how.4")}</li>
          </ol>
        </Card>
        <Card title={t("bak.restore.title")} icon={<Terminal size={18} className="text-accent" />}>
          <p className="text-sm text-secondary">{t("bak.restore.desc")}</p>
          <code
            dir="ltr"
            className="block overflow-x-auto rounded-lg bg-panel-hover px-3 py-2 text-xs text-primary"
          >
            node scripts/restore-backup.mjs &lt;file&gt; --to &lt;postgres-url&gt; --key &lt;key&gt;
          </code>
          <p className="text-xs text-secondary">{t("bak.restore.note")}</p>
        </Card>
      </div>
    </AdminPage>
  );
}
