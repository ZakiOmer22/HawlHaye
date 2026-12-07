"use client";

import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  GripVertical,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { usePreferences } from "@/lib/preferences";
import { Card, btnGhost, btnPrimary, inputCls } from "./AdminUi";
import { BlockPreview } from "./BlockPreview";
import { BlockSettings } from "./BlockSettings";
import {
  CATALOG,
  DEFAULT_STYLE,
  blockHint,
  blockLabel,
  iconOf,
  makeBlock,
  newId,
} from "./reportTypes";
import type { Block, BlockType, ReportStyle, Template } from "./reportTypes";

const FONTS = ["Calibri", "Arial", "Times New Roman", "Georgia", "Cambria", "Verdana", "Tahoma"];
const hexOk = (v: string) => /^[0-9a-fA-F]{6}$/.test(v);

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="text-xs font-bold text-secondary">
      {label}
      <div className="mt-1 flex items-center gap-2">
        <input
          type="color"
          value={`#${hexOk(value) ? value : "000000"}`}
          onChange={(e) => onChange(e.target.value.slice(1).toUpperCase())}
          className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
        />
        <input
          value={value}
          maxLength={6}
          aria-invalid={!hexOk(value)}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9a-fA-F]/g, "").toUpperCase())}
          className="w-24 rounded-lg border border-border bg-panel-hover px-3 py-2 font-mono text-sm text-primary"
        />
      </div>
    </label>
  );
}

export function ReportDesigner({
  style,
  setStyle,
  templates,
  templateId,
  onTemplateChange,
  onReload,
  onMessage,
}: {
  style: ReportStyle;
  setStyle: (s: ReportStyle) => void;
  templates: Template[];
  templateId: string;
  onTemplateChange: (id: string) => void;
  onReload: () => Promise<void>;
  onMessage: (kind: "ok" | "error", text: string) => void;
}) {
  const { t } = usePreferences();
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragType, setDragType] = useState<BlockType | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const past = useRef<ReportStyle[]>([]);
  const future = useRef<ReportStyle[]>([]);
  const last = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const [, bump] = useState(0);

  const commit = (next: ReportStyle, key = "") => {
    const now = Date.now();
    if (!(key && last.current.key === key && now - last.current.at < 1000)) {
      past.current = [...past.current.slice(-49), style];
      future.current = [];
    }
    last.current = { key, at: now };
    setStyle(next);
    bump((n) => n + 1);
  };
  const undo = () => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(style);
    last.current = { key: "", at: 0 };
    setStyle(p);
    bump((n) => n + 1);
  };
  const redo = () => {
    const n = future.current.pop();
    if (!n) return;
    past.current.push(style);
    setStyle(n);
    bump((x) => x + 1);
  };

  const blocks = style.blocks;
  const setBlocks = (b: Block[], key = "") => commit({ ...style, blocks: b }, key);
  const colorsValid = hexOk(style.primary) && hexOk(style.accent);
  const current = templates.find((x) => x.id === templateId);
  const setG = <K extends keyof ReportStyle>(k: K, v: ReportStyle[K]) =>
    commit({ ...style, [k]: v }, `g:${k}`);

  const insertAt = (idx: number, b: Block) => {
    const next = [...blocks];
    next.splice(Math.min(idx, blocks.length), 0, b);
    setBlocks(next);
    setSelected(b.id);
  };
  const add = (type: BlockType) => {
    const at = selected ? blocks.findIndex((b) => b.id === selected) + 1 : blocks.length;
    insertAt(at <= 0 ? blocks.length : at, makeBlock(type));
  };
  const moveTo = (id: string, toIdx: number) => {
    const from = blocks.findIndex((b) => b.id === id);
    if (from < 0) return;
    const next = [...blocks];
    const [item] = next.splice(from, 1);
    next.splice(toIdx > from ? toIdx - 1 : toIdx, 0, item);
    setBlocks(next);
  };
  const step = (id: string, d: -1 | 1) => {
    const i = blocks.findIndex((b) => b.id === id);
    const j = i + d;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    setBlocks(next);
  };
  const dup = (b: Block) => {
    const i = blocks.findIndex((x) => x.id === b.id);
    insertAt(i + 1, { ...structuredClone(b), id: newId() });
  };
  const del = (id: string) => {
    setBlocks(blocks.filter((b) => b.id !== id));
    if (selected === id) setSelected(null);
  };
  const edit = (b: Block) =>
    setBlocks(
      blocks.map((x) => (x.id === b.id ? b : x)),
      `edit:${b.id}`,
    );

  const onDropAt = (idx: number) => {
    if (dragId) moveTo(dragId, idx);
    else if (dragType) insertAt(idx, makeBlock(dragType));
    setDragId(null);
    setDragType(null);
    setOverIdx(null);
  };
  const endDrag = () => {
    setDragId(null);
    setDragType(null);
    setOverIdx(null);
  };

  async function save(update: boolean) {
    setBusy(true);
    try {
      const body = JSON.stringify({ name: update && current ? current.name : name.trim(), style });
      const r =
        update && current
          ? await api<{ data: Template }>(`/admin/security/templates/${current.id}`, {
              method: "PUT",
              body,
            })
          : await api<{ data: Template }>("/admin/security/templates", { method: "POST", body });
      await onReload();
      onTemplateChange(r.data.id);
      setName("");
      onMessage("ok", t("sec.tpl.saved"));
    } catch (e) {
      onMessage("error", e instanceof ApiError ? e.message : t("sec.err.save"));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!current || !window.confirm(t("sec.tpl.confirmDelete"))) return;
    setBusy(true);
    try {
      await api(`/admin/security/templates/${current.id}`, { method: "DELETE" });
      await onReload();
      onTemplateChange("");
      commit(DEFAULT_STYLE);
      onMessage("ok", t("sec.tpl.deleted"));
    } catch (e) {
      onMessage("error", e instanceof ApiError ? e.message : t("sec.err.save"));
    } finally {
      setBusy(false);
    }
  }
  async function sample() {
    const ok = await downloadFile(
      "/admin/security/templates/preview",
      "report-style-preview.docx",
      { method: "POST", body: { style } },
    );
    if (!ok) onMessage("error", t("sec.err.report"));
  }

  const groups = (["content", "layout", "results"] as const).map((g) => ({
    g,
    items: CATALOG.filter((c) => c.group === g),
  }));
  const paper = {
    fontFamily: style.font,
    direction: style.lang === "ar" ? ("rtl" as const) : ("ltr" as const),
  };

  return (
    <Card title={t("dsg.title")}>
      <p className="-mt-2 text-sm text-secondary">{t("dsg.intro")}</p>

      {/* Templates + undo */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[14rem] flex-1 text-xs font-bold text-secondary">
          {t("sec.tpl.pick")}
          <select
            value={templateId}
            onChange={(e) => {
              const id = e.target.value;
              onTemplateChange(id);
              const f = templates.find((x) => x.id === id);
              commit(f ? f.style : DEFAULT_STYLE);
              setSelected(null);
            }}
            className={inputCls}
          >
            <option value="">{t("sec.template.default")}</option>
            {templates.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={undo}
          disabled={past.current.length === 0}
          className={btnGhost}
          aria-label={t("dsg.undo")}
        >
          <Undo2 size={14} /> {t("dsg.undo")}
        </button>
        <button
          onClick={redo}
          disabled={future.current.length === 0}
          className={btnGhost}
          aria-label={t("dsg.redo")}
        >
          <Redo2 size={14} /> {t("dsg.redo")}
        </button>
        <button
          onClick={() => {
            onTemplateChange("");
            commit(DEFAULT_STYLE);
            setSelected(null);
          }}
          className={btnGhost}
        >
          <RotateCcw size={14} /> {t("sec.tpl.reset")}
        </button>
        <button onClick={() => void sample()} disabled={!colorsValid} className={btnGhost}>
          <Download size={14} /> {t("sec.tpl.sample")}
        </button>
      </div>

      {/* Page-wide look */}
      <details className="rounded-xl border border-border bg-panel-hover p-3" open>
        <summary className="cursor-pointer text-sm font-black text-primary">
          {t("dsg.page")}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ColorField
            label={t("sec.style.primary")}
            value={style.primary}
            onChange={(v) => setG("primary", v)}
          />
          <ColorField
            label={t("sec.style.accent")}
            value={style.accent}
            onChange={(v) => setG("accent", v)}
          />
          <label className="text-xs font-bold text-secondary">
            {t("sec.style.font")}
            <select
              value={style.font}
              onChange={(e) => setG("font", e.target.value)}
              className={inputCls}
            >
              {FONTS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-secondary">
            {t("sec.style.size")}
            <input
              type="number"
              min={9}
              max={13}
              step={0.5}
              value={style.baseSize}
              onChange={(e) =>
                setG("baseSize", Math.min(13, Math.max(9, Number(e.target.value) || 10.5)))
              }
              className={inputCls}
            />
          </label>
          <label className="text-xs font-bold text-secondary">
            {t("sec.style.page")}
            <select
              value={style.pageSize}
              onChange={(e) => setG("pageSize", e.target.value as ReportStyle["pageSize"])}
              className={inputCls}
            >
              <option>A4</option>
              <option>Letter</option>
            </select>
          </label>
          <label className="text-xs font-bold text-secondary">
            {t("dsg.margin")}: {style.margin.toFixed(2)}&quot;
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={style.margin}
              onChange={(e) => setG("margin", Number(e.target.value))}
              className="mt-2 w-full"
            />
          </label>
          <label className="text-xs font-bold text-secondary">
            {t("sec.style.lang")}
            <select
              value={style.lang}
              onChange={(e) => setG("lang", e.target.value as ReportStyle["lang"])}
              className={inputCls}
            >
              <option value="en">English</option>
              <option value="so">Soomaali</option>
              <option value="ar">العربية</option>
            </select>
          </label>
          <label className="flex items-center gap-2 self-end rounded-lg border border-border bg-panel px-3 py-2 text-sm text-primary">
            <input
              type="checkbox"
              checked={style.stripedTables}
              onChange={(e) => setG("stripedTables", e.target.checked)}
            />{" "}
            {t("sec.style.striped")}
          </label>
          <label className="text-xs font-bold text-secondary sm:col-span-2">
            {t("sec.style.header")}
            <input
              value={style.headerText}
              maxLength={120}
              onChange={(e) => setG("headerText", e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="text-xs font-bold text-secondary sm:col-span-2">
            {t("sec.style.footer")}
            <input
              value={style.footerText}
              maxLength={160}
              onChange={(e) => setG("footerText", e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border bg-panel px-3 py-2 text-sm text-primary">
            <input
              type="checkbox"
              checked={style.showPageNumbers}
              onChange={(e) => setG("showPageNumbers", e.target.checked)}
            />{" "}
            {t("dsg.pageNumbers")}
          </label>
        </div>
      </details>

      <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
        {/* Palette */}
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start" aria-label={t("dsg.palette")}>
          <p className="text-xs text-secondary">{t("dsg.paletteHelp")}</p>
          {groups.map(({ g, items }) => (
            <div key={g}>
              <p className="mb-1 text-xs font-extrabold uppercase tracking-wider text-accent">
                {t(`dsg.group.${g}` as never)}
              </p>
              <div className="flex flex-wrap gap-2 lg:flex-col">
                {items.map(({ type, icon: Ic }) => (
                  <button
                    key={type}
                    type="button"
                    draggable
                    title={t(blockHint(type))}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", type);
                      e.dataTransfer.effectAllowed = "copy";
                      setDragType(type);
                    }}
                    onDragEnd={endDrag}
                    onClick={() => add(type)}
                    className="flex items-center gap-2 rounded-lg border border-border bg-panel-hover px-3 py-2 text-start text-sm font-bold text-primary hover:border-accent"
                  >
                    <Ic size={15} className="text-accent" />{" "}
                    <span className="flex-1">{t(blockLabel(type))}</span>{" "}
                    <Plus size={13} className="text-secondary" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </aside>

        {/* Page canvas */}
        <div className="min-w-0 rounded-xl bg-slate-200/60 p-3 dark:bg-slate-800/60 sm:p-5">
          <div
            className="mx-auto max-w-[794px] bg-white p-5 shadow-lg sm:p-8"
            style={paper}
            onDragOver={(e) => {
              if (dragId || dragType) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (overIdx === null) onDropAt(blocks.length);
              else onDropAt(overIdx);
            }}
          >
            {blocks.length === 0 && (
              <p className="py-16 text-center text-sm text-slate-400">{t("dsg.empty")}</p>
            )}
            <ul className="space-y-1">
              {blocks.map((b, idx) => {
                const Ic = iconOf(b.type);
                const sel = selected === b.id;
                return (
                  <li
                    key={b.id}
                    onDragOver={(e) => {
                      if (!(dragId || dragType)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setOverIdx(e.clientY < r.top + r.height / 2 ? idx : idx + 1);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onDropAt(overIdx ?? idx);
                    }}
                    className="relative"
                  >
                    {overIdx === idx && (
                      <div className="absolute -top-1 left-0 right-0 z-10 h-1 rounded bg-blue-500" />
                    )}
                    <div
                      className={`group rounded-lg border-2 p-2 transition ${sel ? "border-blue-500 bg-blue-50/40" : "border-transparent hover:border-slate-200"} ${dragId === b.id ? "opacity-40" : ""}`}
                      onClick={() => setSelected(sel ? null : b.id)}
                    >
                      <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-500">
                        <span
                          draggable
                          aria-label={t("dsg.drag")}
                          title={t("dsg.drag")}
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", b.id);
                            e.dataTransfer.effectAllowed = "move";
                            setDragId(b.id);
                          }}
                          onDragEnd={endDrag}
                          onClick={(e) => e.stopPropagation()}
                          className="cursor-grab rounded p-1 hover:bg-slate-100 active:cursor-grabbing"
                        >
                          <GripVertical size={14} />
                        </span>
                        <Ic size={12} />{" "}
                        <span className="flex-1 truncate">{t(blockLabel(b.type))}</span>
                        <span className="flex gap-0.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => step(b.id, -1)}
                            aria-label={t("dsg.up")}
                            className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === blocks.length - 1}
                            onClick={() => step(b.id, 1)}
                            aria-label={t("dsg.down")}
                            className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => dup(b)}
                            aria-label={t("dsg.duplicate")}
                            className="rounded p-1 hover:bg-slate-100"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => del(b.id)}
                            aria-label={t("dsg.remove")}
                            className="rounded p-1 text-red-500 hover:bg-red-50"
                          >
                            <Trash2 size={13} />
                          </button>
                        </span>
                      </div>
                      <BlockPreview block={b} style={style} />
                      {sel && <BlockSettings block={b} onChange={edit} />}
                    </div>
                    {idx === blocks.length - 1 && overIdx === blocks.length && (
                      <div className="absolute -bottom-1 left-0 right-0 z-10 h-1 rounded bg-blue-500" />
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 border-t pt-1 text-center text-[9px] text-slate-400">
              {style.footerText}
              {style.showPageNumbers ? "  |  1" : ""}
            </div>
          </div>
        </div>
      </div>

      {/* Save as template */}
      <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
        <label className="text-xs font-bold text-secondary">
          {t("sec.tpl.name")}
          <input
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            className={`${inputCls} w-64`}
          />
        </label>
        <button
          onClick={() => void save(false)}
          disabled={busy || !name.trim() || !colorsValid}
          className={btnPrimary}
        >
          <Save size={14} /> {t("sec.tpl.save")}
        </button>
        {current && (
          <>
            <button
              onClick={() => void save(true)}
              disabled={busy || !colorsValid}
              className={btnGhost}
            >
              <Save size={14} /> {t("sec.tpl.update")}
            </button>
            <button
              onClick={() => void remove()}
              disabled={busy}
              className={`${btnGhost} text-red-500`}
            >
              <Trash2 size={14} /> {t("sec.tpl.delete")}
            </button>
          </>
        )}
      </div>
      <p className="text-xs text-secondary">{t("sec.tpl.useOnRun")}</p>
    </Card>
  );
}
