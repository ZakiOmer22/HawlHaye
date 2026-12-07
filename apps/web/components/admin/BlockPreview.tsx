"use client";

import { usePreferences } from "@/lib/preferences";
import type { Block, ReportStyle } from "./reportTypes";

/* A small, approximate picture of how each block will look on the page. */

const TOKENS: Record<string, string> = {
  "{title}": "Security Check-up Report",
  "{organization}": "HAWLHAYE",
  "{date}": "1 Jan 2027",
  "{preparedBy}": "Your name",
  "{target}": "This system",
};
const fill = (s: string) => Object.entries(TOKENS).reduce((a, [k, v]) => a.split(k).join(v), s);
const ta = (a: string) => ({ textAlign: a as "left" });
const pxPt = (pt: number) => `${Math.max(7, pt * 1.15)}px`;

export function BlockPreview({ block, style }: { block: Block; style: ReportStyle }) {
  const { t } = usePreferences();
  const P = `#${style.primary}`;
  const A = `#${style.accent}`;
  const pad = { marginTop: 0, marginBottom: 0 };

  switch (block.type) {
    case "logos":
      return (
        <div
          className="flex gap-3"
          style={{
            justifyContent:
              block.align === "center"
                ? "center"
                : block.align === "right"
                  ? "flex-end"
                  : "flex-start",
          }}
        >
          {block.app && <img src="/logo.png" alt="" style={{ height: block.height * 34 }} />}
          {block.uni && <img src="/uoh.png" alt="" style={{ height: block.height * 34 }} />}
          {!block.app && !block.uni && (
            <span className="text-xs text-slate-400">{t("dsg.noLogos")}</span>
          )}
        </div>
      );
    case "title":
      return (
        <div style={ta(block.align)}>
          {block.showOrganization && (
            <p style={{ ...pad, color: P, fontWeight: 900, fontSize: pxPt(block.size) }}>
              HAWLHAYE
            </p>
          )}
          {block.showTitle && (
            <p
              style={{
                ...pad,
                color: A,
                fontWeight: 700,
                fontSize: pxPt(block.size * 0.62),
                borderBottom: `2px solid ${A}`,
                paddingBottom: 2,
              }}
            >
              {t("sec.title")}
            </p>
          )}
        </div>
      );
    case "info":
      return (
        <div className="text-[10px] leading-4 text-slate-500" style={ta(block.align)}>
          {block.showDate && <p>{t("dsg.pv.date")}</p>}
          {block.showPreparedBy && <p>{t("dsg.pv.prepared")}</p>}
          {block.showTarget && <p>{t("dsg.pv.target")}</p>}
          {block.showFocus && <p>{t("dsg.pv.focus")}</p>}
        </div>
      );
    case "heading":
      return (
        <p
          style={{
            ...ta(block.align),
            color: block.color ? `#${block.color}` : P,
            fontWeight: 800,
            fontSize: block.level === "1" ? "15px" : "12px",
            borderBottom: block.level === "1" ? `2px solid ${A}` : undefined,
          }}
        >
          {fill(block.text) || "…"}
        </p>
      );
    case "text":
      return (
        <p
          style={{
            ...ta(block.align),
            fontSize: pxPt(block.size),
            fontWeight: block.bold ? 700 : 400,
            fontStyle: block.italic ? "italic" : "normal",
            color: block.color ? `#${block.color}` : "#334155",
            whiteSpace: "pre-wrap",
          }}
        >
          {fill(block.text) || "…"}
        </p>
      );
    case "callout":
      return (
        <p
          style={{
            ...ta(block.align),
            background: block.fill ? `#${block.fill}` : `${A}22`,
            borderInlineStart: `4px solid ${A}`,
            padding: "6px 10px",
            fontSize: 11,
            color: block.color ? `#${block.color}` : "#334155",
            whiteSpace: "pre-wrap",
          }}
        >
          {fill(block.text) || "…"}
        </p>
      );
    case "table":
      return (
        <table className="w-full border-collapse text-[10px]">
          <tbody>
            {block.rows.map((r, i) => (
              <tr
                key={i}
                style={
                  block.header && i === 0
                    ? { background: P, color: "#fff", fontWeight: 700 }
                    : { background: style.stripedTables && i % 2 ? `${A}22` : undefined }
                }
              >
                {r.map((c, j) => (
                  <td
                    key={j}
                    className="border border-slate-200 px-1.5 py-0.5 text-slate-700"
                    style={block.header && i === 0 ? { color: "#fff" } : undefined}
                  >
                    {fill(c) || " "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "signature":
      return (
        <div className="flex gap-4 pt-5">
          {block.labels.map((l, i) => (
            <div
              key={i}
              className="flex-1 border-t border-slate-400 pt-1 text-[10px] text-slate-500"
            >
              {fill(l) || " "}
            </div>
          ))}
        </div>
      );
    case "divider":
      return (
        <hr
          style={{
            borderTop: `${block.thickness}px solid ${block.color ? `#${block.color}` : A}`,
            borderBottom: 0,
          }}
        />
      );
    case "spacer":
      return (
        <div
          className="flex items-center justify-center rounded border border-dashed border-slate-300 text-[9px] text-slate-400"
          style={{ height: Math.max(10, block.height * 0.9) }}
        >
          {block.height} pt
        </div>
      );
    case "pagebreak":
      return (
        <div className="border-t-2 border-dashed border-slate-300 py-1 text-center text-[9px] uppercase tracking-widest text-slate-400">
          {t("dsg.pv.pagebreak")}
        </div>
      );
    case "summary":
      return (
        <table className="w-full border-collapse text-center text-[10px]">
          <tbody>
            <tr style={{ background: P, color: "#fff", fontWeight: 700 }}>
              {["P", "F", "W", "I", "S"].map((x) => (
                <td key={x} className="py-0.5">
                  {x}
                </td>
              ))}
            </tr>
            <tr className="text-slate-700">
              {[50, 2, 3, 1, 0].map((x, i) => (
                <td key={i} className="border border-slate-200 py-0.5">
                  {x}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      );
    default: {
      const sec = block as Extract<Block, { heading: string }>;
      const title = sec.heading || t(`blk.${block.type}` as never);
      return (
        <div>
          {sec.showHeading && (
            <p style={{ color: P, fontWeight: 800, fontSize: 14, borderBottom: `2px solid ${A}` }}>
              {title}
            </p>
          )}
          <div className="mt-1 space-y-0.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-2 rounded-sm"
                style={{
                  background: i === 0 ? P : `${A}33`,
                  width: `${100 - i * 12}%`,
                  opacity: i === 0 ? 0.85 : 1,
                }}
              />
            ))}
          </div>
        </div>
      );
    }
  }
}
