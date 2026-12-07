import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { z } from "zod";

export type ScanStatus = "PASS" | "FAIL" | "WARN" | "INFO" | "SKIP";
export type ScanResult = {
  area: string;
  name: string;
  status: ScanStatus;
  detail: string;
  /** Plain-language explanation and fix, shown for anything that is not a pass. */
  why?: string;
  fix?: string;
};
export type ReportMeta = {
  title: string;
  organization: string;
  preparedBy: string;
  notes: string;
  areas: string[];
  target: string;
  startedAt: string;
};

/* ───────────────────────────── Style (user-customisable) ───────────────────────────── */

export const REPORT_FONTS = [
  "Calibri",
  "Arial",
  "Times New Roman",
  "Georgia",
  "Cambria",
  "Verdana",
  "Tahoma",
] as const;
export const REPORT_LANGS = ["en", "so", "ar"] as const;
export type ReportLang = (typeof REPORT_LANGS)[number];

const hex = z
  .string()
  .regex(/^#?[0-9a-fA-F]{6}$/)
  .transform((v) => v.replace("#", "").toUpperCase());

const blockId = z.string().regex(/^[\w-]{1,40}$/);
const align = z.enum(["left", "center", "right", "justify"]).default("left");
const pt = (min: number, max: number, def: number) =>
  z.coerce.number().min(min).max(max).default(def);
const spacing = { before: pt(0, 60, 0), after: pt(0, 60, 6) };
const txt = (max: number) => z.string().max(max).default("");
const SECTION_TYPES = ["summary", "notes", "attention", "byArea", "log", "scope"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

const section = <T extends SectionType>(type: T) =>
  z.object({
    id: blockId,
    type: z.literal(type),
    heading: z.string().max(200).default(""),
    showHeading: z.boolean().default(true),
  });

/**
 * Report content is an ordered list of blocks. Users add, remove, reorder and edit them.
 * Text fields accept {title} {organization} {date} {preparedBy} {target}.
 */
export const blockSchema = z.discriminatedUnion("type", [
  z.object({
    id: blockId,
    type: z.literal("logos"),
    app: z.boolean().default(true),
    uni: z.boolean().default(true),
    height: pt(0.4, 2, 1.1),
    align,
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("title"),
    size: pt(12, 44, 26),
    align,
    showOrganization: z.boolean().default(true),
    showTitle: z.boolean().default(true),
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("info"),
    align,
    showDate: z.boolean().default(true),
    showPreparedBy: z.boolean().default(true),
    showTarget: z.boolean().default(true),
    showFocus: z.boolean().default(true),
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("heading"),
    text: txt(200),
    level: z.enum(["1", "2"]).default("1"),
    align,
    color: hex.optional(),
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("text"),
    text: txt(4000),
    align,
    size: pt(7, 24, 10.5),
    bold: z.boolean().default(false),
    italic: z.boolean().default(false),
    color: hex.optional(),
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("callout"),
    text: txt(1000),
    fill: hex.optional(),
    color: hex.optional(),
    align,
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("table"),
    header: z.boolean().default(true),
    rows: z
      .array(z.array(z.string().max(200)).min(1).max(5))
      .min(1)
      .max(12)
      .default([
        ["", ""],
        ["", ""],
      ]),
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("signature"),
    labels: z.array(z.string().max(60)).min(1).max(4).default(["Prepared by", "Approved by"]),
    ...spacing,
  }),
  z.object({
    id: blockId,
    type: z.literal("divider"),
    color: hex.optional(),
    thickness: pt(0.5, 6, 1.5),
    ...spacing,
  }),
  z.object({ id: blockId, type: z.literal("spacer"), height: pt(2, 200, 24) }),
  z.object({ id: blockId, type: z.literal("pagebreak") }),
  // Result sections. An empty heading uses the default title in the report language.
  section("summary"),
  section("notes"),
  section("attention"),
  section("byArea"),
  section("log"),
  section("scope"),
]);
export type Block = z.infer<typeof blockSchema>;

const b = <T extends Block["type"]>(type: T, extra: Record<string, unknown> = {}) =>
  blockSchema.parse({ id: `b-${type}`, type, ...extra });

/** The classic layout, also used for styles saved before blocks existed. */
export function defaultBlocks(legacy: Partial<Record<string, unknown>> = {}): Block[] {
  const sec = (legacy.sections ?? {}) as Record<string, boolean>;
  const on = (k: string) => sec[k] !== false;
  const out: Block[] = [];
  if (legacy.showAppLogo !== false || legacy.showUniLogo !== false) {
    out.push(
      b("logos", {
        app: legacy.showAppLogo !== false,
        uni: legacy.showUniLogo !== false,
        height: legacy.logoHeight ?? 1.1,
        align: legacy.logoAlign ?? "left",
      }),
    );
  }
  out.push(
    b("title", { align: legacy.logoAlign ?? "left" }),
    b("info", { align: legacy.logoAlign ?? "left" }),
  );
  for (const s of SECTION_TYPES) if (s === "scope" ? on("scopeNote") : on(s)) out.push(b(s));
  return out;
}

/** Every field has a default, so a partial or empty object is a valid style. */
export const reportStyleSchema = z
  .object({
    lang: z.enum(REPORT_LANGS).default("en"),
    primary: hex.default("14284B"),
    accent: hex.default("C9A227"),
    font: z.enum(REPORT_FONTS).default("Calibri"),
    baseSize: z.coerce.number().min(9).max(13).default(10.5),
    pageSize: z.enum(["A4", "Letter"]).default("A4"),
    headerText: z.string().trim().max(120).default("HAWLHAYE  |  Security Check-up"),
    footerText: z.string().trim().max(160).default("Confidential"),
    showPageNumbers: z.boolean().default(true),
    stripedTables: z.boolean().default(true),
    margin: z.coerce.number().min(0.5).max(1.5).default(0.76),
    blocks: z.array(blockSchema).max(60).optional(),
    // Legacy fields (styles saved before blocks existed). Only read to build default blocks.
    showAppLogo: z.boolean().optional(),
    showUniLogo: z.boolean().optional(),
    logoHeight: z.coerce.number().optional(),
    logoAlign: z.enum(["left", "center"]).optional(),
    sections: z.record(z.string(), z.boolean()).optional(),
  })
  .prefault({})
  .transform((s) => {
    const { showAppLogo, showUniLogo, logoHeight, logoAlign, sections, blocks, ...rest } = s;
    return {
      ...rest,
      blocks:
        blocks ?? defaultBlocks({ showAppLogo, showUniLogo, logoHeight, logoAlign, sections }),
    };
  });
export type ReportStyle = z.output<typeof reportStyleSchema>;
export const DEFAULT_STYLE: ReportStyle = reportStyleSchema.parse({});

/** Parse anything stored in the database; fall back to the default style if it is damaged. */
export function safeStyle(input: unknown): ReportStyle {
  const r = reportStyleSchema.safeParse(input ?? {});
  return r.success ? r.data : DEFAULT_STYLE;
}

const LABELS: Record<ReportLang, Record<string, string>> = {
  en: {
    passed: "Passed",
    failed: "Failed",
    warnings: "Warnings",
    info: "Info",
    skipped: "Skipped",
    notes: "Notes",
    attention: "Needs attention",
    byArea: "Results by focus area",
    log: "Run log",
    status: "Status",
    fix: "Fix",
    area: "Area",
    check: "Check",
    detail: "Detail",
    nothing: "Nothing needs attention.",
    generated: "Generated",
    preparedBy: "Prepared by",
    target: "Target",
    focus: "Focus areas",
    all: "all",
    page: "Page",
    scope:
      "Scope note: this is an automated, non-destructive check of the running application. It complements, and does not replace, a penetration test. Deeper scans (ZAP active scan, Semgrep, dependency and secret scans) run from the command line: npm run security:scan.",
  },
  so: {
    passed: "Gudbay",
    failed: "Guuldarraystay",
    warnings: "Digniino",
    info: "Macluumaad",
    skipped: "La booday",
    notes: "Xusuus",
    attention: "U baahan dib-u-eegis",
    byArea: "Natiijooyinka goobaha diiradda",
    log: "Diiwaanka socodka",
    status: "Xaalad",
    fix: "Hagaajin",
    area: "Goob",
    check: "Hubin",
    detail: "Faahfaahin",
    nothing: "Waxba uma baahna dib-u-eegis.",
    generated: "La soo saaray",
    preparedBy: "Diyaariyay",
    target: "Bartilmaameed",
    focus: "Goobaha diiradda",
    all: "dhammaan",
    page: "Boggga",
    scope:
      "Xusuusin: kani waa hubin otomaatig ah oo aan wax dhaawacayn oo lagu sameeyay nidaamka socda. Waxay dhammaystirtaa, mana beddesho, imtixaanka galitaanka (penetration test). Baaritaannada qoto dheer (ZAP, Semgrep, dependency iyo sirta) waxaa laga ordaa sadarka amarrada: npm run security:scan.",
  },
  ar: {
    passed: "ناجح",
    failed: "فاشل",
    warnings: "تحذيرات",
    info: "معلومات",
    skipped: "تم تخطيه",
    notes: "ملاحظات",
    attention: "يحتاج إلى اهتمام",
    byArea: "النتائج حسب مجال التركيز",
    log: "سجل التشغيل",
    status: "الحالة",
    fix: "الحل",
    area: "المجال",
    check: "الفحص",
    detail: "التفاصيل",
    nothing: "لا شيء يحتاج إلى اهتمام.",
    generated: "تاريخ الإنشاء",
    preparedBy: "أعدّه",
    target: "الهدف",
    focus: "مجالات التركيز",
    all: "الكل",
    page: "صفحة",
    scope:
      "ملاحظة النطاق: هذا فحص آلي وغير مدمّر للتطبيق العامل. وهو يكمّل اختبار الاختراق ولا يحل محله. تُشغَّل الفحوصات الأعمق (ZAP وSemgrep والاعتماديات والأسرار) من سطر الأوامر: npm run security:scan.",
  },
};

const COLORS: Record<string, string> = {
  PASS: "2E7D32",
  FAIL: "C62828",
  WARN: "B7791F",
  INFO: "1565C0",
  SKIP: "6B7280",
};

/** Mix a hex colour with white: ratio 0 = the colour, 1 = white. */
function tint(h: string, ratio: number): string {
  const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return n
    .map((v) =>
      Math.round(v + (255 - v) * ratio)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase();
}

/** Per-build settings. Building is synchronous, so a module-level context is safe. */
const C = {
  primary: "14284B",
  accent: "C9A227",
  pale: "F7F1DC",
  rule: "D9CFA8",
  font: "Calibri",
  size: 21,
  rtl: false,
  striped: true,
  scale: 1,
};

const esc = (t: unknown) =>
  [...String(t ?? "")]
    .filter((c) => {
      const n = c.charCodeAt(0);
      return n >= 32 || n === 9 || n === 10 || n === 13;
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

type RunOpts = {
  b?: boolean;
  i?: boolean;
  color?: string;
  sz?: number;
  font?: string;
  ltr?: boolean;
};
const run = (t: string, o: RunOpts = {}) => {
  const sz = o.sz ?? C.size;
  const rtl = C.rtl && !o.ltr;
  return `<w:r><w:rPr><w:rFonts w:ascii="${o.font ?? C.font}" w:hAnsi="${o.font ?? C.font}" w:cs="${o.font ?? C.font}"/>${o.b ? "<w:b/><w:bCs/>" : ""}${o.i ? "<w:i/><w:iCs/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${rtl ? "<w:rtl/>" : ""}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
};

type ParaOpts = RunOpts & {
  style?: string;
  before?: number;
  after?: number;
  border?: boolean;
  jc?: string;
};
const para = (t: string, o: ParaOpts = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}${o.border ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${C.accent}"/></w:pBdr>` : ""}${C.rtl && !o.ltr ? "<w:bidi/>" : ""}<w:spacing w:before="${o.before ?? 60}" w:after="${o.after ?? 60}"/>${o.jc ? `<w:jc w:val="${o.jc}"/>` : ""}</w:pPr>${run(t, o)}</w:p>`;

const cell = (t: string, w: number, o: RunOpts & { fill?: string } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w * C.scale)}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}</w:tcPr><w:p><w:pPr>${C.rtl ? "<w:bidi/>" : ""}<w:spacing w:before="40" w:after="40"/></w:pPr>${run(t, { sz: Math.max(14, C.size - 3), ...o })}</w:p></w:tc>`;

function table(headers: string[] | null, rows: string[][], widths: number[], statusCol = -1) {
  const borders = `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((x) => `<w:${x} w:val="single" w:sz="4" w:color="${C.rule}"/>`)
    .join("")}</w:tblBorders>`;
  const head = headers
    ? `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers
        .map((h, i) => cell(h, widths[i], { b: true, color: "FFFFFF", fill: C.primary }))
        .join("")}</w:tr>`
    : "";
  const body = rows
    .map(
      (r, ri) =>
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r
          .map((c, i) =>
            i === statusCol
              ? cell(c, widths[i], {
                  b: true,
                  color: "FFFFFF",
                  fill: COLORS[c] ?? "6B7280",
                  ltr: true,
                })
              : cell(c, widths[i], { fill: C.striped && ri % 2 ? C.pale : undefined }),
          )
          .join("")}</w:tr>`,
    )
    .join("");
  const total = Math.round(widths.reduce((a, b) => a + b, 0) * C.scale);
  return `<w:tbl><w:tblPr>${C.rtl ? "<w:bidiVisual/>" : ""}<w:tblW w:w="${total}" w:type="dxa"/>${borders}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${Math.round(w * C.scale)}"/>`).join("")}</w:tblGrid>${head}${body}</w:tbl>${para("", { after: 120 })}`;
}

function crc32(buf: Buffer): number {
  return zlib.crc32(buf);
}

function zip(files: Record<string, string | Buffer>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const nm = Buffer.from(name);
    const crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x0800, 6);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nm.length, 26);
    parts.push(h, nm, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nm.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, nm);
    offset += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

function readLogo(name: string): Buffer | null {
  for (const base of [path.resolve("public"), path.resolve("apps/api/public")]) {
    try {
      const f = path.join(base, name);
      if (fs.existsSync(f) && fs.statSync(f).size < 6_000_000) return fs.readFileSync(f);
    } catch {
      /* try next */
    }
  }
  return null;
}

function imgXml(rid: string, id: number, buf: Buffer, heightIn: number): string {
  const isPng = buf.slice(1, 4).toString() === "PNG";
  const w = isPng ? buf.readUInt32BE(16) : 1;
  const h = isPng ? buf.readUInt32BE(20) : 1;
  const cy = Math.round(heightIn * 914400);
  const cx = Math.round((cy * w) / h);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="logo${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="logo${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

export const SAMPLE_RESULTS: ScanResult[] = [
  { area: "headers", name: "Content-Security-Policy present", status: "PASS", detail: "" },
  {
    area: "headers",
    name: "Referrer-Policy present",
    status: "WARN",
    detail: "Header missing on the web app",
  },
  {
    area: "authz",
    name: "Protected route without a cookie returns 401",
    status: "PASS",
    detail: "HTTP 401",
  },
  {
    area: "cors",
    name: "Cross-origin POST with a cookie is blocked",
    status: "FAIL",
    detail: "Sample failing check",
  },
  {
    area: "caching",
    name: "API responses are not cached",
    status: "INFO",
    detail: "Cache-Control: no-store",
  },
];
export const SAMPLE_LOG = [
  "Sample report: preview only",
  "Headers: 2 checks",
  "Authorization: 1 check",
  "CORS: 1 check",
  "Caching: 1 check",
];

const jcOf = (a: string | undefined) => (a === "justify" ? "both" : a);

export function buildSecurityReportDocx(
  meta: ReportMeta,
  results: ScanResult[],
  log: string[],
  areaLabels: Record<string, string>,
  styleInput: unknown = DEFAULT_STYLE,
): Buffer {
  const st = safeStyle(styleInput);
  const L = LABELS[st.lang];
  const letter = st.pageSize === "Letter";
  const [pgW, pgH] = letter ? [12240, 15840] : [11906, 16838];
  const mTw = Math.round(st.margin * 1440);
  Object.assign(C, {
    primary: st.primary,
    accent: st.accent,
    pale: tint(st.accent, 0.86),
    rule: tint(st.accent, 0.55),
    font: st.font,
    size: Math.round(st.baseSize * 2),
    rtl: st.lang === "ar",
    striped: st.stripedTables,
    scale: (pgW - 2 * mTw) / 9000,
  });

  const when = new Date().toLocaleString(
    st.lang === "ar" ? "ar" : st.lang === "so" ? "so" : "en-GB",
    {
      timeZone: "Africa/Mogadishu",
    },
  );
  const fill = (t: string) =>
    t
      .replace(/\{title\}/g, meta.title)
      .replace(/\{organization\}/g, meta.organization)
      .replace(/\{date\}/g, when)
      .replace(/\{preparedBy\}/g, meta.preparedBy)
      .replace(/\{target\}/g, meta.target);
  const hp = (v: number) => Math.round(v * 2);
  const sp = (b: { before?: number; after?: number }) => ({
    before: (b.before ?? 0) * 20,
    after: (b.after ?? 6) * 20,
  });

  const count = (s: ScanStatus) => results.filter((r) => r.status === s).length;
  const needLogoApp = st.blocks.some((b) => b.type === "logos" && b.app);
  const needLogoUni = st.blocks.some((b) => b.type === "logos" && b.uni);
  const appBuf = readLogo("logo.png");
  const uniBuf = needLogoUni ? readLogo("uoh.png") : null;
  let imgId = 101;
  const body: string[] = [];

  for (const blk of st.blocks) {
    switch (blk.type) {
      case "logos": {
        const imgs = [
          blk.app && appBuf ? imgXml("rIdImg1", imgId++, appBuf, blk.height) : "",
          blk.uni && uniBuf ? imgXml("rIdImg2", imgId++, uniBuf, blk.height) : "",
        ].filter(Boolean);
        if (!imgs.length) break;
        body.push(
          `<w:p><w:pPr>${C.rtl ? "<w:bidi/>" : ""}<w:spacing w:before="${blk.before * 20}" w:after="${blk.after * 20}"/><w:jc w:val="${jcOf(blk.align)}"/></w:pPr>${imgs.join(run("      "))}</w:p>`,
        );
        break;
      }
      case "title": {
        if (blk.showOrganization) {
          body.push(
            para(meta.organization || "HAWLHAYE", {
              sz: hp(blk.size),
              b: true,
              color: C.primary,
              ...sp({ before: blk.before, after: 0 }),
              jc: jcOf(blk.align),
            }),
          );
        }
        if (blk.showTitle) {
          body.push(
            para(meta.title || "Security Check-up Report", {
              sz: hp(blk.size * 0.62),
              b: true,
              color: C.accent,
              border: true,
              ...sp({ before: 0, after: blk.after }),
              jc: jcOf(blk.align),
            }),
          );
        }
        break;
      }
      case "info": {
        const lines: string[] = [];
        if (blk.showDate) lines.push(`${L.generated}: ${when} (Africa/Mogadishu)`);
        if (blk.showPreparedBy && meta.preparedBy)
          lines.push(`${L.preparedBy}: ${meta.preparedBy}`);
        if (blk.showTarget) lines.push(`${L.target}: ${meta.target}`);
        if (blk.showFocus)
          lines.push(
            `${L.focus}: ${meta.areas.map((a) => areaLabels[a] ?? a).join(", ") || L.all}`,
          );
        lines.forEach((l, i) =>
          body.push(
            para(l, {
              color: "6B7280",
              jc: jcOf(blk.align),
              before: i === 0 ? blk.before * 20 : 40,
              after: i === lines.length - 1 ? blk.after * 20 : 40,
            }),
          ),
        );
        break;
      }
      case "heading":
        body.push(
          blk.level === "1"
            ? para(fill(blk.text), {
                style: "Heading1",
                color: blk.color,
                jc: jcOf(blk.align),
                ...sp({ before: blk.before || 12, after: blk.after }),
              })
            : para(fill(blk.text), {
                b: true,
                sz: hp(st.baseSize + 2),
                color: blk.color ?? C.primary,
                jc: jcOf(blk.align),
                ...sp({ before: blk.before || 8, after: blk.after }),
              }),
        );
        break;
      case "text":
        for (const [i, line] of fill(blk.text).split(/\r?\n/).entries()) {
          body.push(
            para(line, {
              sz: hp(blk.size),
              b: blk.bold,
              i: blk.italic,
              color: blk.color,
              jc: jcOf(blk.align),
              before: i === 0 ? blk.before * 20 : 0,
              after: blk.after * 20,
            }),
          );
        }
        break;
      case "callout": {
        const f = blk.fill ?? C.pale;
        const lines = fill(blk.text)
          .split(/\r?\n/)
          .map((l) => para(l, { color: blk.color, jc: jcOf(blk.align), before: 40, after: 40 }));
        const w = Math.round(9000 * C.scale);
        body.push(
          `<w:tbl><w:tblPr>${C.rtl ? "<w:bidiVisual/>" : ""}<w:tblW w:w="${w}" w:type="dxa"/><w:tblBorders><w:left w:val="single" w:sz="36" w:color="${C.accent}"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="160" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${w}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${f}"/></w:tcPr>${lines.join("")}</w:tc></w:tr></w:tbl>${para("", { before: 0, after: blk.after * 20 })}`,
        );
        break;
      }
      case "table": {
        const cols = Math.max(...blk.rows.map((r) => r.length));
        const rows = blk.rows.map((r) => Array.from({ length: cols }, (_, i) => fill(r[i] ?? "")));
        const w = Math.floor(9000 / cols);
        const widths = Array.from({ length: cols }, () => w);
        body.push(blk.header ? table(rows[0], rows.slice(1), widths) : table(null, rows, widths));
        break;
      }
      case "signature": {
        const n = blk.labels.length;
        const w = Math.floor(9000 / n);
        const cells = blk.labels
          .map(
            (l) =>
              `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w * C.scale)}" w:type="dxa"/></w:tcPr>${para("", { before: 700, after: 0 })}<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="6B7280"/></w:pBdr>${C.rtl ? "<w:bidi/>" : ""}<w:spacing w:before="0" w:after="0"/><w:ind w:left="0" w:right="240"/></w:pPr>${run(fill(l), { color: "6B7280", sz: hp(st.baseSize - 1) })}</w:p></w:tc>`,
          )
          .join("");
        body.push(
          `<w:tbl><w:tblPr>${C.rtl ? "<w:bidiVisual/>" : ""}<w:tblW w:w="${Math.round(9000 * C.scale)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${Array.from({ length: n }, () => `<w:gridCol w:w="${Math.round(w * C.scale)}"/>`).join("")}</w:tblGrid><w:tr>${cells}</w:tr></w:tbl>${para("", { before: 0, after: blk.after * 20 })}`,
        );
        break;
      }
      case "divider":
        body.push(
          `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="${Math.round(blk.thickness * 8)}" w:space="1" w:color="${blk.color ?? C.accent}"/></w:pBdr><w:spacing w:before="${blk.before * 20}" w:after="${blk.after * 20}"/></w:pPr></w:p>`,
        );
        break;
      case "spacer":
        body.push(
          `<w:p><w:pPr><w:spacing w:before="${Math.round(blk.height * 20)}" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>`,
        );
        break;
      case "pagebreak":
        body.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
        break;
      case "summary":
        body.push(
          table(
            [L.passed, L.failed, L.warnings, L.info, L.skipped],
            [
              [
                String(count("PASS")),
                String(count("FAIL")),
                String(count("WARN")),
                String(count("INFO")),
                String(count("SKIP")),
              ],
            ],
            [1800, 1800, 1800, 1800, 1800],
          ),
        );
        break;
      case "notes":
        if (!meta.notes.trim()) break;
        if (blk.showHeading) body.push(para(fill(blk.heading) || L.notes, { style: "Heading1" }));
        for (const line of meta.notes.split(/\r?\n/).slice(0, 60)) body.push(para(line));
        break;
      case "attention": {
        const attention = results.filter((r) => r.status === "FAIL" || r.status === "WARN");
        if (blk.showHeading)
          body.push(para(fill(blk.heading) || L.attention, { style: "Heading1" }));
        body.push(
          attention.length
            ? table(
                [L.status, L.area, L.check, L.detail],
                attention.map((r) => [
                  r.status,
                  areaLabels[r.area] ?? r.area,
                  r.name,
                  [r.detail, r.fix ? `${L.fix}: ${r.fix}` : ""].filter(Boolean).join(" · "),
                ]),
                [900, 1700, 2800, 3600],
                0,
              )
            : para(L.nothing),
        );
        break;
      }
      case "byArea":
        if (blk.showHeading) body.push(para(fill(blk.heading) || L.byArea, { style: "Heading1" }));
        for (const a of meta.areas) {
          const rows = results.filter((r) => r.area === a);
          if (!rows.length) continue;
          body.push(para(areaLabels[a] ?? a, { b: true, color: C.primary, before: 160 }));
          body.push(
            table(
              [L.status, L.check, L.detail],
              rows.map((r) => [r.status, r.name, r.detail]),
              [900, 4200, 3900],
              0,
            ),
          );
        }
        break;
      case "log":
        if (blk.showHeading) body.push(para(fill(blk.heading) || L.log, { style: "Heading1" }));
        for (const l of log.slice(0, 400))
          body.push(
            para(l.slice(0, 170), { font: "Consolas", sz: 15, before: 0, after: 0, ltr: true }),
          );
        break;
      case "scope":
        if (blk.showHeading && blk.heading)
          body.push(para(fill(blk.heading), { style: "Heading1" }));
        body.push(para(L.scope, { color: "6B7280", before: 240, sz: 17 }));
        break;
    }
  }

  const W =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const hSize = Math.round((st.baseSize + 5) * 2);
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${st.font}" w:hAnsi="${st.font}" w:cs="${st.font}"/><w:sz w:val="${C.size}"/><w:szCs w:val="${C.size}"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${C.accent}"/></w:pBdr><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${C.primary}"/><w:sz w:val="${hSize}"/></w:rPr></w:style></w:styles>`;

  const pageNo = st.showPageNumbers
    ? `<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">  |  ${esc(L.page)} </w:t></w:r><w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>`
    : "";
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body.join("")}<w:sectPr><w:headerReference w:type="default" r:id="rIdHdr"/><w:footerReference w:type="default" r:id="rIdFtr"/><w:pgSz w:w="${pgW}" w:h="${pgH}"/><w:pgMar w:top="${mTw + 100}" w:right="${mTw}" w:bottom="${mTw}" w:left="${mTw}" w:header="600" w:footer="600"/></w:sectPr></w:body></w:document>`;

  const files: Record<string, string | Buffer> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": doc,
    "word/styles.xml": styles,
  };
  const rels: string[] = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    `<Relationship Id="rIdHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`,
    `<Relationship Id="rIdFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`,
  ];
  const rule = `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${C.accent}"/></w:pBdr>`;
  const headerLogo = needLogoApp || st.headerText.length > 0 ? appBuf : null;
  files["word/header1.xml"] =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${W}><w:p><w:pPr>${rule}${C.rtl ? "<w:bidi/>" : ""}</w:pPr>${headerLogo && needLogoApp ? imgXml("rIdImg1", 201, headerLogo, 0.35) : ""}${run(`   ${fill(st.headerText)}`, { color: C.primary, b: true, sz: 18 })}</w:p></w:hdr>`;
  files["word/footer1.xml"] =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${W}><w:p><w:pPr>${C.rtl ? "<w:bidi/>" : ""}<w:jc w:val="center"/></w:pPr>${run(fill(st.footerText), { color: "6B7280", sz: 16 })}${pageNo}</w:p></w:ftr>`;
  const imgRel = (id: string, target: string) =>
    `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`;
  if (appBuf && needLogoApp) {
    files["word/media/logo1.png"] = appBuf;
    rels.push(imgRel("rIdImg1", "media/logo1.png"));
    files["word/_rels/header1.xml.rels"] =
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imgRel("rIdImg1", "media/logo1.png")}</Relationships>`;
  }
  if (uniBuf) {
    files["word/media/logo2.png"] = uniBuf;
    rels.push(imgRel("rIdImg2", "media/logo2.png"));
  }
  files["word/_rels/document.xml.rels"] =
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
  return zip(files);
}
