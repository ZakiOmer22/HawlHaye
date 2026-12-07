"use client";

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Plus, X } from "lucide-react";
import { usePreferences } from "@/lib/preferences";
import type { TranslationKey } from "@/lib/i18n";
import { inputCls } from "./AdminUi";
import type { Align, Block } from "./reportTypes";

type K = TranslationKey;
type Field =
  | { kind: "text" | "textarea"; key: string; label: K; max?: number }
  | { kind: "number"; key: string; label: K; min: number; max: number; step: number }
  | { kind: "bool"; key: string; label: K }
  | { kind: "color"; key: string; label: K }
  | { kind: "align"; key: string; label: K }
  | { kind: "level"; key: string; label: K };

const SP: Field[] = [
  { kind: "number", key: "before", label: "dsg.f.before" as K, min: 0, max: 60, step: 1 },
  { kind: "number", key: "after", label: "dsg.f.after" as K, min: 0, max: 60, step: 1 },
];
const f = (kind: Field["kind"], key: string, label: string, extra: Record<string, unknown> = {}) =>
  ({ kind, key, label: `dsg.f.${label}` as K, ...extra }) as Field;

const FIELDS: Record<string, Field[]> = {
  logos: [
    f("bool", "app", "appLogo"),
    f("bool", "uni", "uniLogo"),
    f("number", "height", "logoHeight", { min: 0.4, max: 2, step: 0.1 }),
    f("align", "align", "align"),
    ...SP,
  ],
  title: [
    f("bool", "showOrganization", "showOrg"),
    f("bool", "showTitle", "showTitle"),
    f("number", "size", "size", { min: 12, max: 44, step: 1 }),
    f("align", "align", "align"),
    ...SP,
  ],
  info: [
    f("bool", "showDate", "showDate"),
    f("bool", "showPreparedBy", "showPrepared"),
    f("bool", "showTarget", "showTarget"),
    f("bool", "showFocus", "showFocus"),
    f("align", "align", "align"),
    ...SP,
  ],
  heading: [
    f("text", "text", "text", { max: 200 }),
    f("level", "level", "level"),
    f("align", "align", "align"),
    f("color", "color", "color"),
    ...SP,
  ],
  text: [
    f("textarea", "text", "text", { max: 4000 }),
    f("number", "size", "size", { min: 7, max: 24, step: 0.5 }),
    f("bool", "bold", "bold"),
    f("bool", "italic", "italic"),
    f("align", "align", "align"),
    f("color", "color", "color"),
    ...SP,
  ],
  callout: [
    f("textarea", "text", "text", { max: 1000 }),
    f("color", "fill", "fill"),
    f("color", "color", "color"),
    f("align", "align", "align"),
    ...SP,
  ],
  table: [f("bool", "header", "tableHeader"), ...SP],
  signature: [...SP],
  divider: [
    f("color", "color", "color"),
    f("number", "thickness", "thickness", { min: 0.5, max: 6, step: 0.5 }),
    ...SP,
  ],
  spacer: [f("number", "height", "height", { min: 2, max: 200, step: 2 })],
  pagebreak: [],
};
const SECTION_FIELDS: Field[] = [
  f("bool", "showHeading", "showHeading"),
  f("text", "heading", "heading", { max: 200 }),
];

const ALIGNS: { v: Align; icon: typeof AlignLeft }[] = [
  { v: "left", icon: AlignLeft },
  { v: "center", icon: AlignCenter },
  { v: "right", icon: AlignRight },
  { v: "justify", icon: AlignJustify },
];

const hexOk = (v: string) => /^[0-9a-fA-F]{6}$/.test(v);

export function BlockSettings({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  const { t } = usePreferences();
  const rec = block as unknown as Record<string, unknown>;
  const set = (key: string, value: unknown) => onChange({ ...block, [key]: value } as Block);
  const fields = FIELDS[block.type] ?? SECTION_FIELDS;

  return (
    <div
      className="mt-3 space-y-3 rounded-xl border border-border bg-panel p-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((fd) => {
          const v = rec[fd.key];
          switch (fd.kind) {
            case "text":
              return (
                <label key={fd.key} className="text-xs font-bold text-secondary sm:col-span-2">
                  {t(fd.label)}
                  <input
                    value={String(v ?? "")}
                    maxLength={fd.max}
                    onChange={(e) => set(fd.key, e.target.value)}
                    className={inputCls}
                  />
                </label>
              );
            case "textarea":
              return (
                <label key={fd.key} className="text-xs font-bold text-secondary sm:col-span-2">
                  {t(fd.label)}
                  <textarea
                    value={String(v ?? "")}
                    maxLength={fd.max}
                    rows={4}
                    onChange={(e) => set(fd.key, e.target.value)}
                    className={inputCls}
                  />
                  <span className="mt-1 block font-normal">{t("dsg.f.tokens")}</span>
                </label>
              );
            case "number":
              return (
                <label key={fd.key} className="text-xs font-bold text-secondary">
                  {t(fd.label)}
                  <input
                    type="number"
                    min={fd.min}
                    max={fd.max}
                    step={fd.step}
                    value={Number(v ?? 0)}
                    onChange={(e) =>
                      set(
                        fd.key,
                        Math.min(fd.max, Math.max(fd.min, Number(e.target.value) || fd.min)),
                      )
                    }
                    className={inputCls}
                  />
                </label>
              );
            case "bool":
              return (
                <label
                  key={fd.key}
                  className="flex items-center gap-2 rounded-lg border border-border bg-panel-hover px-3 py-2 text-sm text-primary"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(v)}
                    onChange={(e) => set(fd.key, e.target.checked)}
                  />{" "}
                  {t(fd.label)}
                </label>
              );
            case "color": {
              const val = typeof v === "string" ? v : "";
              return (
                <div key={fd.key} className="text-xs font-bold text-secondary">
                  {t(fd.label)}
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={`#${hexOk(val) ? val : "000000"}`}
                      onChange={(e) => set(fd.key, e.target.value.slice(1).toUpperCase())}
                      className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
                      aria-label={t(fd.label)}
                    />
                    <button
                      type="button"
                      disabled={!val}
                      onClick={() => set(fd.key, undefined)}
                      className="text-xs font-bold text-accent disabled:opacity-40"
                    >
                      {t("dsg.f.useTheme")}
                    </button>
                  </div>
                </div>
              );
            }
            case "align":
              return (
                <div key={fd.key} className="text-xs font-bold text-secondary">
                  {t(fd.label)}
                  <div className="mt-1 flex gap-1" role="group">
                    {ALIGNS.map(({ v: av, icon: Ic }) => (
                      <button
                        key={av}
                        type="button"
                        aria-pressed={v === av}
                        aria-label={av}
                        onClick={() => set(fd.key, av)}
                        className={`rounded-lg border px-3 py-2 ${v === av ? "border-accent bg-accent text-black" : "border-border bg-panel-hover text-primary"}`}
                      >
                        <Ic size={14} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            case "level":
              return (
                <label key={fd.key} className="text-xs font-bold text-secondary">
                  {t(fd.label)}
                  <select
                    value={String(v)}
                    onChange={(e) => set(fd.key, e.target.value)}
                    className={inputCls}
                  >
                    <option value="1">{t("dsg.f.levelBig")}</option>
                    <option value="2">{t("dsg.f.levelSmall")}</option>
                  </select>
                </label>
              );
          }
        })}
      </div>

      {block.type === "table" && (
        <TableEditor rows={block.rows} onChange={(rows) => set("rows", rows)} />
      )}
      {block.type === "signature" && (
        <LinesEditor lines={block.labels} onChange={(l) => set("labels", l)} />
      )}
    </div>
  );
}

function LinesEditor({ lines, onChange }: { lines: string[]; onChange: (l: string[]) => void }) {
  const { t } = usePreferences();
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-secondary">{t("dsg.f.signLabels")}</p>
      {lines.map((l, i) => (
        <div key={i} className="flex gap-2">
          <input
            value={l}
            maxLength={60}
            onChange={(e) => onChange(lines.map((x, j) => (j === i ? e.target.value : x)))}
            className={`${inputCls} mt-0`}
          />
          <button
            type="button"
            disabled={lines.length <= 1}
            aria-label={t("dsg.remove")}
            onClick={() => onChange(lines.filter((_, j) => j !== i))}
            className="rounded-lg border border-border px-2 text-secondary disabled:opacity-40"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={lines.length >= 4}
        onClick={() => onChange([...lines, ""])}
        className="flex items-center gap-1 text-xs font-bold text-accent disabled:opacity-40"
      >
        <Plus size={12} /> {t("dsg.f.addLine")}
      </button>
    </div>
  );
}

function TableEditor({ rows, onChange }: { rows: string[][]; onChange: (r: string[][]) => void }) {
  const { t } = usePreferences();
  const cols = Math.max(...rows.map((r) => r.length));
  const setCell = (r: number, c: number, v: string) =>
    onChange(
      rows.map((row, i) =>
        i === r ? Array.from({ length: cols }, (_, j) => (j === c ? v : (row[j] ?? ""))) : row,
      ),
    );
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1">
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {Array.from({ length: cols }, (_, c) => (
                  <td key={c}>
                    <input
                      value={row[c] ?? ""}
                      maxLength={200}
                      onChange={(e) => setCell(r, c, e.target.value)}
                      className={`${inputCls} mt-0 min-w-[7rem] ${r === 0 ? "font-bold" : ""}`}
                      aria-label={`${r + 1}.${c + 1}`}
                    />
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    disabled={rows.length <= 1}
                    aria-label={t("dsg.remove")}
                    onClick={() => onChange(rows.filter((_, i) => i !== r))}
                    className="rounded-lg border border-border p-2 text-secondary disabled:opacity-40"
                  >
                    <X size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-3 text-xs font-bold text-accent">
        <button
          type="button"
          disabled={rows.length >= 12}
          onClick={() => onChange([...rows, Array.from({ length: cols }, () => "")])}
          className="flex items-center gap-1 disabled:opacity-40"
        >
          <Plus size={12} /> {t("dsg.f.addRow")}
        </button>
        <button
          type="button"
          disabled={cols >= 5}
          onClick={() =>
            onChange(rows.map((r) => [...Array.from({ length: cols }, (_, j) => r[j] ?? ""), ""]))
          }
          className="flex items-center gap-1 disabled:opacity-40"
        >
          <Plus size={12} /> {t("dsg.f.addCol")}
        </button>
        <button
          type="button"
          disabled={cols <= 1}
          onClick={() => onChange(rows.map((r) => r.slice(0, cols - 1)))}
          className="flex items-center gap-1 text-secondary disabled:opacity-40"
        >
          <X size={12} /> {t("dsg.f.delCol")}
        </button>
      </div>
    </div>
  );
}
