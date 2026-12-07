"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2, RotateCcw } from "lucide-react";
import { usePreferences } from "@/lib/preferences";
import {
  buildXlsx,
  downloadXlsx,
  DEFAULT_XLSX_STYLE,
  XLSX_FONTS,
  type XlsxStyle,
} from "@/lib/xlsx";

/** The saved look (the date format comes from Organization & region). */
export type ExportLook = Omit<XlsxStyle, "dateFormat">;

export const DEFAULT_LOOK: ExportLook = {
  primary: DEFAULT_XLSX_STYLE.primary,
  accent: DEFAULT_XLSX_STYLE.accent,
  font: DEFAULT_XLSX_STYLE.font,
  fontSize: DEFAULT_XLSX_STYLE.fontSize,
  stripedRows: DEFAULT_XLSX_STYLE.stripedRows,
  borders: DEFAULT_XLSX_STYLE.borders,
  coverSheet: DEFAULT_XLSX_STYLE.coverSheet,
  freezeHeader: DEFAULT_XLSX_STYLE.freezeHeader,
  autoFilter: DEFAULT_XLSX_STYLE.autoFilter,
  landscape: DEFAULT_XLSX_STYLE.landscape,
  titleBanner: DEFAULT_XLSX_STYLE.titleBanner,
  footerText: DEFAULT_XLSX_STYLE.footerText,
  rightToLeft: DEFAULT_XLSX_STYLE.rightToLeft,
};

const PRESETS: { name: string; primary: string; accent: string }[] = [
  { name: "Navy & Gold", primary: "#0F172A", accent: "#E8BC69" },
  { name: "Emerald", primary: "#064E3B", accent: "#34D399" },
  { name: "Royal blue", primary: "#1E3A8A", accent: "#60A5FA" },
  { name: "Teal", primary: "#134E4A", accent: "#2DD4BF" },
  { name: "Burgundy", primary: "#7F1D1D", accent: "#FBBF24" },
  { name: "Graphite", primary: "#111827", accent: "#9CA3AF" },
];

const field =
  "w-full rounded-xl border border-border bg-app px-3 py-2 text-sm text-primary outline-none focus:border-accent";
const label = "text-xs font-bold uppercase tracking-wider text-muted";

function Toggle({
  title,
  checked,
  onChange,
}: {
  title: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-app/50 px-3 py-2.5 cursor-pointer">
      <span className="text-sm font-bold text-primary">{title}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 accent-accent cursor-pointer"
      />
    </label>
  );
}

function tint(hex: string, t: number): string {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (
    "#" +
    c
      .map((v) =>
        Math.round(v + (255 - v) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function onColor(hex: string): string {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#1F2937" : "#FFFFFF";
}

export function ExportDesigner({
  value,
  onChange,
  organization,
  dateFormat,
}: {
  value: ExportLook;
  onChange: (next: ExportLook) => void;
  organization: string;
  dateFormat: XlsxStyle["dateFormat"];
}) {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof ExportLook>(k: K, v: ExportLook[K]) =>
    onChange({ ...value, [k]: v });

  const sample = () => {
    setBusy(true);
    try {
      const now = new Date();
      const day = (n: number) => new Date(now.getTime() - n * 86400000);
      const bytes = buildXlsx(
        {
          organization: organization || "HAWLHAYE",
          title: t("xl.sample.title"),
          details: [
            [t("xl.sample.range"), "30"],
            [t("xl.sample.office"), "—"],
          ],
        },
        [
          {
            name: t("xl.sample.sheet1"),
            title: t("xl.sample.sheet1"),
            kpis: [
              { label: t("xl.sample.total"), value: 128 },
              { label: t("xl.sample.done"), value: 90, tone: "good" },
              { label: t("xl.sample.late"), value: 7, tone: "bad" },
              { label: t("xl.sample.review"), value: 12, tone: "info" },
            ],
            columns: [
              { header: t("xl.sample.col.code") },
              { header: t("xl.sample.col.title"), width: 38 },
              { header: t("xl.sample.col.status") },
              { header: t("xl.sample.col.days"), fmt: "int" },
              { header: t("xl.sample.col.due"), fmt: "date" },
            ],
            rows: [
              ["T-101", "Lab equipment inventory", { v: "Completed", tone: "good" }, 3, day(-2)],
              ["T-102", "Exam timetable draft", { v: "In review", tone: "info" }, 5, day(-5)],
              ["T-103", "Server room cooling", { v: "Blocked", tone: "bad" }, 9, day(2)],
              ["T-104", "Student records audit", { v: "In progress", tone: "warn" }, 2, day(-9)],
            ],
            totals: [t("xl.sample.total"), null, null, 19, null],
          },
        ],
        { ...value, dateFormat },
      );
      downloadXlsx("hawl-sample-export", bytes);
    } finally {
      setBusy(false);
    }
  };

  const p = value.primary;
  const stripe = tint(p, 0.95);
  const fontFamily = `${value.font}, Calibri, Arial, sans-serif`;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-5 min-w-0">
        <div>
          <p className={label}>{t("xl.presets")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((pr) => (
              <button
                key={pr.name}
                type="button"
                onClick={() => onChange({ ...value, primary: pr.primary, accent: pr.accent })}
                title={pr.name}
                className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold text-primary transition hover:border-accent ${value.primary === pr.primary && value.accent === pr.accent ? "border-accent bg-accent/10" : "border-border bg-app"}`}
              >
                <span className="h-4 w-4 rounded" style={{ background: pr.primary }} />
                <span
                  className="h-4 w-4 rounded -ml-3 ring-2 ring-panel"
                  style={{ background: pr.accent }}
                />
                {pr.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {(
            [
              ["primary", t("xl.primary")],
              ["accent", t("xl.accent")],
            ] as const
          ).map(([k, lab]) => (
            <label key={k} className="space-y-1.5">
              <span className={label}>{lab}</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={value[k]}
                  onChange={(e) => set(k, e.target.value.toUpperCase())}
                  className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-app p-1"
                />
                <input
                  value={value[k]}
                  maxLength={7}
                  onChange={(e) =>
                    /^#[0-9A-Fa-f]{0,6}$/.test(e.target.value) &&
                    set(k, e.target.value.toUpperCase())
                  }
                  className={field + " font-mono"}
                />
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="space-y-1.5">
            <span className={label}>{t("xl.font")}</span>
            <select
              value={value.font}
              onChange={(e) => set("font", e.target.value)}
              className={field}
            >
              {XLSX_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={label}>{t("xl.size")}</span>
            <select
              value={value.fontSize}
              onChange={(e) => set("fontSize", Number(e.target.value))}
              className={field}
            >
              {[9, 10, 11, 12, 13].map((n) => (
                <option key={n} value={n}>
                  {n} pt
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className={label}>{t("xl.borders")}</span>
            <select
              value={value.borders}
              onChange={(e) => set("borders", e.target.value as ExportLook["borders"])}
              className={field}
            >
              <option value="none">{t("xl.borders.none")}</option>
              <option value="light">{t("xl.borders.light")}</option>
              <option value="grid">{t("xl.borders.grid")}</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className={label}>{t("xl.footer")}</span>
          <input
            value={value.footerText}
            maxLength={120}
            onChange={(e) => set("footerText", e.target.value)}
            placeholder={t("xl.footer.ph")}
            className={field}
          />
        </label>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Toggle
            title={t("xl.cover")}
            checked={value.coverSheet}
            onChange={(v) => set("coverSheet", v)}
          />
          <Toggle
            title={t("xl.banner")}
            checked={value.titleBanner}
            onChange={(v) => set("titleBanner", v)}
          />
          <Toggle
            title={t("xl.striped")}
            checked={value.stripedRows}
            onChange={(v) => set("stripedRows", v)}
          />
          <Toggle
            title={t("xl.freeze")}
            checked={value.freezeHeader}
            onChange={(v) => set("freezeHeader", v)}
          />
          <Toggle
            title={t("xl.filter")}
            checked={value.autoFilter}
            onChange={(v) => set("autoFilter", v)}
          />
          <Toggle
            title={t("xl.landscape")}
            checked={value.landscape}
            onChange={(v) => set("landscape", v)}
          />
          <Toggle
            title={t("xl.rtl")}
            checked={value.rightToLeft}
            onChange={(v) => set("rightToLeft", v)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={sample}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-text hover:bg-accent-hover transition disabled:opacity-50"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
            {t("xl.sample")}
          </button>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_LOOK)}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-app px-4 py-2.5 text-sm font-bold text-primary hover:bg-panel-hover transition"
          >
            <RotateCcw size={16} /> {t("xl.reset")}
          </button>
        </div>
      </div>

      {/* Live preview */}
      <div className="min-w-0">
        <p className={label}>{t("xl.preview")}</p>
        <div
          dir={value.rightToLeft ? "rtl" : "ltr"}
          className="mt-2 overflow-hidden rounded-xl border border-border bg-white text-[#1F2937] shadow-sm"
          style={{ fontFamily, fontSize: value.fontSize + 2 }}
        >
          <div
            className="px-4 py-3"
            style={{
              background: value.titleBanner ? p : "transparent",
              color: value.titleBanner ? onColor(p) : p,
            }}
          >
            <div className="text-lg font-bold">{t("xl.sample.sheet1")}</div>
            <div className="text-xs opacity-80">{organization || "HAWLHAYE"}</div>
          </div>
          <div style={{ height: 3, background: value.accent }} />
          <div className="grid grid-cols-4 gap-px p-3" style={{ background: "#fff" }}>
            {[
              [t("xl.sample.total"), "128", p],
              [t("xl.sample.done"), "90", "#047857"],
              [t("xl.sample.late"), "7", "#B91C1C"],
              [t("xl.sample.review"), "12", "#1D4ED8"],
            ].map(([l, v, c]) => (
              <div key={l} className="px-2 py-2 text-center" style={{ background: tint(p, 0.93) }}>
                <div className="text-[9px] font-bold uppercase text-slate-500">{l}</div>
                <div className="text-xl font-extrabold" style={{ color: c }}>
                  {v}
                </div>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto px-3 pb-3">
            <table
              className="w-full border-collapse text-start"
              style={{ fontSize: value.fontSize + 1 }}
            >
              <thead>
                <tr
                  style={{
                    background: p,
                    color: onColor(p),
                    borderBottom: `3px solid ${value.accent}`,
                  }}
                >
                  {[
                    "xl.sample.col.code",
                    "xl.sample.col.title",
                    "xl.sample.col.status",
                    "xl.sample.col.days",
                  ].map((k) => (
                    <th key={k} className="px-2 py-1.5 text-start font-bold">
                      {t(k as "xl.sample.col.code")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ["T-101", "Lab equipment inventory", "Completed", "3", "#D1FAE5", "#047857"],
                  ["T-102", "Exam timetable draft", "In review", "5", "#DBEAFE", "#1D4ED8"],
                  ["T-103", "Server room cooling", "Blocked", "9", "#FEE2E2", "#B91C1C"],
                  ["T-104", "Student records audit", "In progress", "2", "#FEF3C7", "#B45309"],
                ].map((r, i) => (
                  <tr
                    key={r[0]}
                    style={{
                      background: value.stripedRows && i % 2 === 1 ? stripe : "transparent",
                      borderBottom:
                        value.borders === "none"
                          ? "none"
                          : `1px solid ${value.borders === "grid" ? "#CBD5E1" : "#E5E7EB"}`,
                    }}
                  >
                    <td className="px-2 py-1.5">{r[0]}</td>
                    <td className="px-2 py-1.5">{r[1]}</td>
                    <td
                      className="px-2 py-1.5 text-center font-bold"
                      style={{ background: r[4], color: r[5] }}
                    >
                      {r[2]}
                    </td>
                    <td className="px-2 py-1.5 text-end">{r[3]}</td>
                  </tr>
                ))}
                <tr
                  style={{
                    background: tint(value.accent, 0.8),
                    borderTop: `2px solid ${value.accent}`,
                    color: p,
                  }}
                >
                  <td className="px-2 py-1.5 font-bold" colSpan={3}>
                    {t("xl.sample.total")}
                  </td>
                  <td className="px-2 py-1.5 text-end font-bold">19</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-2 text-xs text-secondary">{t("xl.note")}</p>
      </div>
    </div>
  );
}
