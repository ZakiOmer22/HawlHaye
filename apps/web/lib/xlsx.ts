// apps/web/lib/xlsx.ts
// Builds real, styled Excel (.xlsx) workbooks in the browser with no dependency.
// Cover sheet, title banner, KPI strip, striped tables, totals, colour-coded status cells,
// frozen header, filter buttons, print setup (landscape, repeat header, footer) and RTL support.
// Text is always written as text (never as a formula), so a cell such as "=1+1" cannot run.

export type XlsxTone = "good" | "warn" | "bad" | "info" | "muted";
export type XlsxFmt = "text" | "int" | "dec" | "pct" | "date" | "datetime";

export type XlsxCell =
  | string
  | number
  | boolean
  | Date
  | null
  | undefined
  | { v: string | number | boolean | Date | null; tone?: XlsxTone; bold?: boolean; fmt?: XlsxFmt };

export interface XlsxColumn {
  header: string;
  /** Number/date format applied to every cell of the column. */
  fmt?: XlsxFmt;
  align?: "left" | "center" | "right";
  /** Fixed width in characters. Leave empty to size from the content. */
  width?: number;
}

export interface XlsxSheet {
  name: string;
  title?: string;
  subtitle?: string;
  kpis?: { label: string; value: string | number; tone?: XlsxTone }[];
  columns: XlsxColumn[];
  rows: XlsxCell[][];
  /** Optional totals row; use null for blank cells. */
  totals?: (string | number | null)[];
  note?: string;
}

export interface XlsxStyle {
  primary: string;
  accent: string;
  font: string;
  fontSize: number;
  stripedRows: boolean;
  borders: "none" | "light" | "grid";
  coverSheet: boolean;
  freezeHeader: boolean;
  autoFilter: boolean;
  landscape: boolean;
  titleBanner: boolean;
  footerText: string;
  dateFormat: "YMD" | "DMY" | "MDY";
  rightToLeft: boolean;
}

export const XLSX_FONTS = [
  "Calibri",
  "Arial",
  "Segoe UI",
  "Cambria",
  "Tahoma",
  "Verdana",
  "Times New Roman",
] as const;

export const DEFAULT_XLSX_STYLE: XlsxStyle = {
  primary: "#0F172A",
  accent: "#E8BC69",
  font: "Calibri",
  fontSize: 10,
  stripedRows: true,
  borders: "light",
  coverSheet: true,
  freezeHeader: true,
  autoFilter: true,
  landscape: true,
  titleBanner: true,
  footerText: "",
  dateFormat: "YMD",
  rightToLeft: false,
};

export interface XlsxMeta {
  organization: string;
  title: string;
  generatedBy?: string;
  /** Shown on the cover sheet, for example the filters that were applied. */
  details?: [string, string][];
}

// ───────────────────────── helpers ─────────────────────────

const enc = new TextEncoder();

function esc(s: string): string {
  // Strip characters that are illegal in XML 1.0, then escape.
  return (
    s
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

function cleanHex(h: string, fallback: string): string {
  return /^#?[0-9A-Fa-f]{6}$/.test(h) ? h.replace("#", "").toUpperCase() : fallback;
}

function rgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

/** Mix a colour towards white (t = 0 keeps it, t = 1 is white). */
function tint(hex: string, t: number): string {
  const [r, g, b] = rgb(hex);
  const m = (c: number) =>
    Math.round(c + (255 - c) * t)
      .toString(16)
      .padStart(2, "0");
  return (m(r) + m(g) + m(b)).toUpperCase();
}

/** Black or white, whichever reads better on this background. */
function readable(hex: string): string {
  const [r, g, b] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "1F2937" : "FFFFFF";
}

function colName(i: number): string {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function sheetName(raw: string, used: Set<string>): string {
  let n =
    raw
      .replace(/[\\/?*[\]:]/g, " ")
      .trim()
      .slice(0, 31) || "Sheet";
  let k = 2;
  const base = n;
  while (used.has(n.toLowerCase())) {
    const suffix = ` ${k++}`;
    n = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(n.toLowerCase());
  return n;
}

function serial(d: Date): number {
  return (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569;
}

// ───────────────────────── zip (stored) ─────────────────────────

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true);
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, f.data.length, true);
    h.setUint32(22, f.data.length, true);
    h.setUint16(26, name.length, true);
    h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let pos = 0;
  for (const p of all) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

// ───────────────────────── style registry ─────────────────────────

interface FontDef {
  b?: boolean;
  i?: boolean;
  sz: number;
  color: string;
}
interface XfDef {
  font: FontDef;
  fill?: string;
  border?: "none" | "hair" | "grid" | "head" | "total";
  numFmt?: number;
  h?: "left" | "center" | "right";
  v?: "center" | "top";
  wrap?: boolean;
  indent?: number;
}

const TONES: Record<XlsxTone, { color: string; fill?: string }> = {
  good: { color: "047857", fill: "D1FAE5" },
  warn: { color: "B45309", fill: "FEF3C7" },
  bad: { color: "B91C1C", fill: "FEE2E2" },
  info: { color: "1D4ED8", fill: "DBEAFE" },
  muted: { color: "64748B" },
};

class Registry {
  fonts: string[] = [];
  fills: string[] = [];
  borders: string[] = [];
  xfs: string[] = [];
  private fontIdx = new Map<string, number>();
  private fillIdx = new Map<string, number>();
  private borderIdx = new Map<string, number>();
  private xfIdx = new Map<string, number>();
  numFmts: { id: number; code: string }[] = [];

  constructor(
    private font: string,
    private line: string,
    private accent: string,
  ) {
    this.fills.push(
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
    );
    this.borders.push("<border><left/><right/><top/><bottom/><diagonal/></border>");
    this.xf({ font: { sz: 10, color: "1F2937" } }); // xf 0 = default
  }

  fmt(code: string): number {
    const f = this.numFmts.find((x) => x.code === code);
    if (f) return f.id;
    const id = 164 + this.numFmts.length;
    this.numFmts.push({ id, code });
    return id;
  }

  private fontId(f: FontDef): number {
    const k = JSON.stringify(f);
    let i = this.fontIdx.get(k);
    if (i === undefined) {
      i = this.fonts.length;
      this.fonts.push(
        `<font>${f.b ? "<b/>" : ""}${f.i ? "<i/>" : ""}<sz val="${f.sz}"/><color rgb="FF${f.color}"/><name val="${esc(this.font)}"/><family val="2"/></font>`,
      );
      this.fontIdx.set(k, i);
    }
    return i;
  }

  private fillId(c?: string): number {
    if (!c) return 0;
    let i = this.fillIdx.get(c);
    if (i === undefined) {
      i = this.fills.length;
      this.fills.push(
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`,
      );
      this.fillIdx.set(c, i);
    }
    return i;
  }

  private borderId(kind?: XfDef["border"]): number {
    if (!kind || kind === "none") return 0;
    let i = this.borderIdx.get(kind);
    if (i === undefined) {
      const side = (n: string, style?: string, color?: string) =>
        style ? `<${n} style="${style}"><color rgb="FF${color}"/></${n}>` : `<${n}/>`;
      let x = "";
      if (kind === "hair")
        x = side("left") + side("right") + side("top") + side("bottom", "thin", this.line);
      else if (kind === "grid")
        x =
          side("left", "thin", this.line) +
          side("right", "thin", this.line) +
          side("top", "thin", this.line) +
          side("bottom", "thin", this.line);
      else if (kind === "head")
        x = side("left") + side("right") + side("top") + side("bottom", "medium", this.accent);
      else
        x =
          side("left") +
          side("right") +
          side("top", "medium", this.accent) +
          side("bottom", "thin", this.line);
      i = this.borders.length;
      this.borders.push(`<border>${x}<diagonal/></border>`);
      this.borderIdx.set(kind, i);
    }
    return i;
  }

  xf(d: XfDef): number {
    const k = JSON.stringify(d);
    let i = this.xfIdx.get(k);
    if (i === undefined) {
      const fo = this.fontId(d.font);
      const fi = this.fillId(d.fill);
      const bo = this.borderId(d.border);
      const nf = d.numFmt ?? 0;
      const align = `<alignment${d.h ? ` horizontal="${d.h}"` : ""} vertical="${d.v ?? "center"}"${d.wrap ? ' wrapText="1"' : ""}${d.indent ? ` indent="${d.indent}"` : ""}/>`;
      i = this.xfs.length;
      this.xfs.push(
        `<xf numFmtId="${nf}" fontId="${fo}" fillId="${fi}" borderId="${bo}" xfId="0"${nf ? ' applyNumberFormat="1"' : ""} applyFont="1"${fi ? ' applyFill="1"' : ""}${bo ? ' applyBorder="1"' : ""} applyAlignment="1">${align}</xf>`,
      );
      this.xfIdx.set(k, i);
    }
    return i;
  }

  xml(): string {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (this.numFmts.length
        ? `<numFmts count="${this.numFmts.length}">${this.numFmts.map((n) => `<numFmt numFmtId="${n.id}" formatCode="${esc(n.code)}"/>`).join("")}</numFmts>`
        : "") +
      `<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join("")}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join("")}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>"
    );
  }
}

// ───────────────────────── builder ─────────────────────────

interface Cell {
  r: number;
  c: number;
  s: number;
  v?: string | number | boolean;
}

function cellXml(cell: Cell): string {
  const ref = colName(cell.c) + (cell.r + 1);
  if (cell.v === undefined || cell.v === "") return `<c r="${ref}" s="${cell.s}"/>`;
  if (typeof cell.v === "number") {
    return Number.isFinite(cell.v)
      ? `<c r="${ref}" s="${cell.s}"><v>${cell.v}</v></c>`
      : `<c r="${ref}" s="${cell.s}"/>`;
  }
  if (typeof cell.v === "boolean")
    return `<c r="${ref}" s="${cell.s}" t="b"><v>${cell.v ? 1 : 0}</v></c>`;
  return `<c r="${ref}" s="${cell.s}" t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`;
}

function textLen(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (v instanceof Date) return 16;
  return String(v).length;
}

export function buildXlsx(
  meta: XlsxMeta,
  sheetsIn: XlsxSheet[],
  styleIn?: Partial<XlsxStyle>,
): Uint8Array {
  const S: XlsxStyle = { ...DEFAULT_XLSX_STYLE, ...styleIn };
  const primary = cleanHex(S.primary, "0F172A");
  const accent = cleanHex(S.accent, "E8BC69");
  const font = (XLSX_FONTS as readonly string[]).includes(S.font) ? S.font : "Calibri";
  const sz = Math.min(14, Math.max(8, Math.round(S.fontSize)));
  const line = "D5DBE5";
  const stripe = tint(primary, 0.95);
  const reg = new Registry(font, line, accent);
  const onPrimary = readable(primary);
  const ink = "1F2937";

  const dateCode =
    { YMD: "yyyy-mm-dd", DMY: "dd/mm/yyyy", MDY: "mm/dd/yyyy" }[S.dateFormat] ?? "yyyy-mm-dd";
  const NF = {
    int: reg.fmt("#,##0"),
    dec: reg.fmt("#,##0.00"),
    pct: reg.fmt('0.0"%"'),
    date: reg.fmt(dateCode),
    datetime: reg.fmt(`${dateCode} hh:mm`),
  };
  const numFmtOf = (f?: XlsxFmt): number | undefined => (f && f !== "text" ? NF[f] : undefined);
  const bodyBorder: XfDef["border"] =
    S.borders === "none" ? "none" : S.borders === "grid" ? "grid" : "hair";

  const used = new Set<string>();
  const out: {
    name: string;
    xml: string;
    rows: number;
    tab: string;
    hasFilter: boolean;
    headerRow: number;
    cols: number;
  }[] = [];
  const now = new Date();
  const when = `${now.toLocaleDateString()} ${now.toLocaleTimeString()}`;
  const footerLeft = (S.footerText || meta.organization || "").slice(0, 80);

  // Shared pieces of sheet XML
  const sheetViews = (freezeRow?: number, tabSelected?: boolean) =>
    `<sheetViews><sheetView showGridLines="0"${S.rightToLeft ? ' rightToLeft="1"' : ""}${tabSelected ? ' tabSelected="1"' : ""} workbookViewId="0" zoomScale="100">` +
    (freezeRow
      ? `<pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freezeRow + 1}" sqref="A${freezeRow + 1}"/>`
      : "") +
    "</sheetView></sheetViews>";

  const pageXml = () =>
    '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.7" header="0.3" footer="0.3"/>' +
    `<pageSetup paperSize="9" orientation="${S.landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>` +
    `<headerFooter><oddFooter>&amp;L${esc(footerLeft)}&amp;CPage &amp;P of &amp;N&amp;R${esc(now.toLocaleDateString())}</oddFooter></headerFooter>`;

  // ───────── data sheets ─────────
  const dataSheets = sheetsIn.map((sh, idx) => {
    const name = sheetName(sh.name, used);
    const ncols = Math.max(1, sh.columns.length);
    const cells: Cell[] = [];
    const merges: string[] = [];
    const heights = new Map<number, number>();
    let r = 0;

    const titleStyle = reg.xf({
      font: { b: true, sz: sz + 8, color: S.titleBanner ? onPrimary : primary },
      fill: S.titleBanner ? primary : undefined,
      h: "left",
      indent: 1,
    });
    const subStyle = reg.xf({
      font: { sz: sz, color: S.titleBanner ? onPrimary : "64748B" },
      fill: S.titleBanner ? primary : undefined,
      h: "left",
      indent: 1,
    });
    const fillBand = (row: number, style: number) => {
      for (let c = 1; c < ncols; c++) cells.push({ r: row, c, s: style });
      if (ncols > 1) merges.push(`A${row + 1}:${colName(ncols - 1)}${row + 1}`);
    };

    cells.push({ r, c: 0, s: titleStyle, v: sh.title ?? meta.title });
    fillBand(r, titleStyle);
    heights.set(r, 34);
    r++;
    const subText = sh.subtitle ?? `${meta.organization} · ${when}`;
    cells.push({ r, c: 0, s: subStyle, v: subText });
    fillBand(r, subStyle);
    heights.set(r, 20);
    r++;
    // accent line under the banner
    const accentStyle = reg.xf({ font: { sz: 2, color: ink }, fill: accent });
    for (let c = 0; c < ncols; c++) cells.push({ r, c, s: accentStyle });
    heights.set(r, 4);
    r++;
    heights.set(r, 10);
    r++; // spacer

    // KPI strip: label row + value row, each KPI takes one column
    if (sh.kpis && sh.kpis.length) {
      const list = sh.kpis.slice(0, ncols);
      const lab = reg.xf({
        font: { b: true, sz: sz - 1, color: "64748B" },
        fill: tint(primary, 0.93),
        h: "center",
        border: "none",
      });
      list.forEach((k, c) => cells.push({ r, c, s: lab, v: k.label.toUpperCase() }));
      heights.set(r, 18);
      r++;
      list.forEach((k, c) => {
        const t = k.tone ? TONES[k.tone].color : primary;
        const val = reg.xf({
          font: { b: true, sz: sz + 8, color: t },
          fill: tint(primary, 0.93),
          h: "center",
          numFmt: typeof k.value === "number" ? NF.int : undefined,
        });
        cells.push({ r, c, s: val, v: k.value });
      });
      heights.set(r, 32);
      r++;
      heights.set(r, 10);
      r++;
    }

    // Header
    const headerRow = r;
    sh.columns.forEach((col, c) => {
      const hs = reg.xf({
        font: { b: true, sz, color: onPrimary },
        fill: primary,
        border: "head",
        h: col.align ?? (col.fmt && col.fmt !== "text" ? "right" : "left"),
        wrap: true,
        indent: 1,
      });
      cells.push({ r, c, s: hs, v: col.header });
    });
    heights.set(r, 26);
    r++;

    // Body
    const widths = sh.columns.map((c) => Math.max(8, textLen(c.header) * 1.15 + 3));
    sh.rows.forEach((row, ri) => {
      const zebra = S.stripedRows && ri % 2 === 1 ? stripe : undefined;
      sh.columns.forEach((col, c) => {
        const raw = row[c];
        let v: string | number | boolean | Date | null | undefined;
        let tone: XlsxTone | undefined;
        let bold = false;
        let fmt = col.fmt;
        if (raw !== null && typeof raw === "object" && !(raw instanceof Date)) {
          v = raw.v;
          tone = raw.tone;
          bold = !!raw.bold;
          fmt = raw.fmt ?? fmt;
        } else v = raw as typeof v;
        if (v instanceof Date) {
          v = serial(v);
          fmt = fmt === "datetime" ? "datetime" : fmt === "date" ? "date" : "datetime";
        }
        if (typeof v === "string" && fmt && fmt !== "text") {
          const n = Number(v);
          if (v.trim() !== "" && Number.isFinite(n)) v = n;
        }
        const numeric = typeof v === "number";
        const t = tone ? TONES[tone] : undefined;
        const align = col.align ?? (numeric ? "right" : tone ? "center" : "left");
        const long = typeof v === "string" && v.length > 48;
        const s = reg.xf({
          font: { b: bold || (tone ? tone !== "muted" : false), sz, color: t?.color ?? ink },
          fill: t?.fill ?? zebra,
          border: bodyBorder,
          numFmt: numeric || typeof raw === "object" ? numFmtOf(fmt) : undefined,
          h: align,
          wrap: long,
          v: long ? "top" : "center",
          indent: align === "left" ? 1 : 0,
        });
        cells.push({
          r,
          c,
          s,
          v: v === null ? undefined : (v as string | number | boolean | undefined),
        });
        const len =
          typeof v === "number" ? Math.min(textLen(v) + 3, 18) : Math.min(textLen(v) + 3, 60);
        if (len > widths[c]) widths[c] = len;
      });
      r++;
    });

    // Totals
    if (sh.totals) {
      sh.columns.forEach((col, c) => {
        const v = sh.totals![c];
        const numeric = typeof v === "number";
        const s = reg.xf({
          font: { b: true, sz, color: primary },
          fill: tint(accent, 0.8),
          border: "total",
          numFmt: numeric ? numFmtOf(col.fmt ?? "int") : undefined,
          h: numeric ? "right" : "left",
          indent: numeric ? 0 : 1,
        });
        cells.push({ r, c, s, v: v === null || v === undefined ? undefined : v });
      });
      r++;
    }

    if (sh.note) {
      r++;
      const ns = reg.xf({
        font: { i: true, sz: sz - 1, color: "64748B" },
        h: "left",
        wrap: true,
        v: "top",
      });
      cells.push({ r, c: 0, s: ns, v: sh.note });
      if (ncols > 1) merges.push(`A${r + 1}:${colName(ncols - 1)}${r + 1}`);
      heights.set(r, Math.max(18, Math.ceil(sh.note.length / (ncols * 12)) * 15));
      r++;
    }

    const lastDataRow = headerRow + sh.rows.length + 1; // 1-based last body row
    const hasFilter = S.autoFilter && sh.rows.length > 0;

    // Keep the banner readable on narrow tables: widen columns until the sheet is at least 72 wide.
    const total = widths.reduce((a, b) => a + Math.min(60, b), 0);
    if (total < 72) {
      const k = 72 / total;
      for (let c = 0; c < widths.length; c++) widths[c] = widths[c] * k;
    }
    // Column widths: fit to content, but never narrower than the banner needs for single-column sheets
    const colsXml =
      "<cols>" +
      widths
        .map((w, c) => {
          const fixed = sh.columns[c].width;
          const width = Math.round((fixed ?? Math.min(60, Math.max(9, w))) * 10) / 10;
          return `<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"/>`;
        })
        .join("") +
      "</cols>";

    // Group cells by row
    const byRow = new Map<number, Cell[]>();
    for (const cell of cells) {
      const a = byRow.get(cell.r) ?? [];
      a.push(cell);
      byRow.set(cell.r, a);
    }
    const rowsXml = [...byRow.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([ri, cs]) => {
        cs.sort((a, b) => a.c - b.c);
        const ht = heights.get(ri);
        return `<row r="${ri + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${cs.map(cellXml).join("")}</row>`;
      })
      .join("");

    const xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<sheetPr><tabColor rgb="FF${accent}"/><pageSetUpPr fitToPage="1"/></sheetPr>` +
      `<dimension ref="A1:${colName(ncols - 1)}${Math.max(r, 1)}"/>` +
      sheetViews(
        S.freezeHeader && sh.rows.length ? headerRow + 1 : undefined,
        !S.coverSheet && idx === 0,
      ) +
      '<sheetFormatPr defaultRowHeight="18" customHeight="1"/>' +
      colsXml +
      `<sheetData>${rowsXml}</sheetData>` +
      (hasFilter
        ? `<autoFilter ref="A${headerRow + 1}:${colName(ncols - 1)}${lastDataRow}"/>`
        : "") +
      (merges.length
        ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
        : "") +
      pageXml() +
      "</worksheet>";
    out.push({
      name,
      xml,
      rows: sh.rows.length,
      tab: accent,
      hasFilter,
      headerRow: headerRow + 1,
      cols: ncols,
    });
    return name;
  });

  // ───────── cover sheet ─────────
  let coverXml = "";
  const coverName = sheetName("Summary", used);
  if (S.coverSheet) {
    const cells: Cell[] = [];
    const merges: string[] = [];
    const heights = new Map<number, number>();
    const band = (row: number, style: number, last = 5) => {
      for (let c = 1; c <= last; c++) cells.push({ r: row, c, s: style });
      merges.push(`A${row + 1}:${colName(last)}${row + 1}`);
    };
    const big = reg.xf({
      font: { b: true, sz: 24, color: onPrimary },
      fill: primary,
      h: "left",
      indent: 2,
    });
    const mid = reg.xf({ font: { sz: 12, color: onPrimary }, fill: primary, h: "left", indent: 2 });
    const org = reg.xf({
      font: { b: true, sz: 11, color: accent },
      fill: primary,
      h: "left",
      indent: 2,
    });
    let r = 0;
    cells.push({ r, c: 0, s: org, v: meta.organization.toUpperCase() });
    band(r, org);
    heights.set(r, 30);
    r++;
    cells.push({ r, c: 0, s: big, v: meta.title });
    band(r, big);
    heights.set(r, 52);
    r++;
    cells.push({
      r,
      c: 0,
      s: mid,
      v: `Generated ${when}${meta.generatedBy ? ` by ${meta.generatedBy}` : ""}`,
    });
    band(r, mid);
    heights.set(r, 28);
    r++;
    const acc = reg.xf({ font: { sz: 2, color: ink }, fill: accent });
    for (let c = 0; c <= 5; c++) cells.push({ r, c, s: acc });
    heights.set(r, 5);
    r += 2;

    const h2 = reg.xf({
      font: { b: true, sz: 12, color: primary },
      border: "head",
      h: "left",
      indent: 1,
    });
    const label = reg.xf({
      font: { b: true, sz, color: "475569" },
      fill: tint(primary, 0.95),
      border: bodyBorder,
      h: "left",
      indent: 1,
    });
    const value = reg.xf({
      font: { sz, color: ink },
      border: bodyBorder,
      h: "left",
      indent: 1,
      wrap: true,
    });
    if (meta.details && meta.details.length) {
      cells.push({ r, c: 0, s: h2, v: "Report details" });
      for (let c = 1; c <= 5; c++) cells.push({ r, c, s: h2 });
      merges.push(`A${r + 1}:F${r + 1}`);
      r++;
      for (const [k, v] of meta.details) {
        cells.push({ r, c: 0, s: label, v: k });
        cells.push({ r, c: 1, s: value, v });
        for (let c = 2; c <= 5; c++) cells.push({ r, c, s: value });
        merges.push(`B${r + 1}:F${r + 1}`);
        r++;
      }
      r++;
    }
    cells.push({ r, c: 0, s: h2, v: "Contents" });
    for (let c = 1; c <= 5; c++) cells.push({ r, c, s: h2 });
    merges.push(`A${r + 1}:F${r + 1}`);
    r++;
    const th = reg.xf({
      font: { b: true, sz, color: onPrimary },
      fill: primary,
      h: "left",
      indent: 1,
    });
    const thr = reg.xf({ font: { b: true, sz, color: onPrimary }, fill: primary, h: "right" });
    cells.push({ r, c: 0, s: th, v: "Sheet" });
    cells.push({ r, c: 1, s: th, v: "What it shows" });
    for (let c = 2; c <= 4; c++) cells.push({ r, c, s: th });
    merges.push(`B${r + 1}:E${r + 1}`);
    cells.push({ r, c: 5, s: thr, v: "Rows" });
    heights.set(r, 22);
    r++;
    const num = reg.xf({
      font: { sz, color: ink },
      border: bodyBorder,
      h: "right",
      numFmt: NF.int,
    });
    dataSheets.forEach((n, i) => {
      const sh = sheetsIn[i];
      cells.push({ r, c: 0, s: value, v: n });
      cells.push({ r, c: 1, s: value, v: sh.title ?? sh.name });
      for (let c = 2; c <= 4; c++) cells.push({ r, c, s: value });
      merges.push(`B${r + 1}:E${r + 1}`);
      cells.push({ r, c: 5, s: num, v: sh.rows.length });
      r++;
    });
    r++;
    const foot = reg.xf({
      font: { i: true, sz: sz - 1, color: "64748B" },
      h: "left",
      wrap: true,
      v: "top",
    });
    cells.push({
      r,
      c: 0,
      s: foot,
      v: "Figures reflect the filters shown above at the time this file was created.",
    });
    merges.push(`A${r + 1}:F${r + 1}`);
    r++;

    const byRow = new Map<number, Cell[]>();
    for (const cell of cells) {
      const a = byRow.get(cell.r) ?? [];
      a.push(cell);
      byRow.set(cell.r, a);
    }
    const rowsXml = [...byRow.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([ri, cs]) => {
        cs.sort((a, b) => a.c - b.c);
        const ht = heights.get(ri);
        return `<row r="${ri + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${cs.map(cellXml).join("")}</row>`;
      })
      .join("");
    coverXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<sheetPr><tabColor rgb="FF${primary}"/><pageSetUpPr fitToPage="1"/></sheetPr>` +
      `<dimension ref="A1:F${r}"/>` +
      sheetViews(undefined, true) +
      '<sheetFormatPr defaultRowHeight="18" customHeight="1"/>' +
      '<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="5" width="22" customWidth="1"/><col min="6" max="6" width="12" customWidth="1"/></cols>' +
      `<sheetData>${rowsXml}</sheetData>` +
      `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` +
      pageXml() +
      "</worksheet>";
  }

  // ───────── package ─────────
  const ordered = S.coverSheet
    ? [{ name: coverName, xml: coverXml, hasFilter: false, headerRow: 0, cols: 6 }, ...out]
    : out;
  const files: { name: string; data: Uint8Array }[] = [];
  const add = (name: string, xml: string) => files.push({ name, data: enc.encode(xml) });
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  add(
    "[Content_Types].xml",
    head +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      ordered
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
        )
        .join("") +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>',
  );
  add(
    "_rels/.rels",
    head +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
  );
  const names = ordered.map((s) => s.name);
  const defined = "";
  const titles = ordered
    .map((s, i) =>
      s.headerRow
        ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${s.name.replace(/'/g, "''")}'!$${s.headerRow}:$${s.headerRow}</definedName>`
        : "",
    )
    .join("");
  add(
    "xl/workbook.xml",
    head +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000" activeTab="0"/></bookViews><sheets>' +
      names
        .map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("") +
      "</sheets>" +
      (defined || titles ? `<definedNames>${defined}${titles}</definedNames>` : "") +
      "</workbook>",
  );
  add(
    "xl/_rels/workbook.xml.rels",
    head +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      ordered
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join("") +
      `<Relationship Id="rId${ordered.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  ordered.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, s.xml));
  add("xl/styles.xml", reg.xml());
  const iso = now.toISOString().replace(/\.\d+Z$/, "Z");
  add(
    "docProps/core.xml",
    head +
      `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(meta.title)}</dc:title><dc:creator>${esc(meta.generatedBy || meta.organization)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`,
  );
  add(
    "docProps/app.xml",
    head +
      `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>HAWLHAYE</Application><Company>${esc(meta.organization)}</Company></Properties>`,
  );
  return zip(files);
}

/** Save the workbook through the browser's download. */
export function downloadXlsx(filename: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes); // plain ArrayBuffer-backed copy for Blob
  const blob = new Blob([copy], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
