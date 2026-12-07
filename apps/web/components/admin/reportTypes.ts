import type { LucideIcon } from "lucide-react";
import {
  ImageIcon,
  Heading1,
  Info,
  Type,
  Quote,
  Table2,
  PenLine,
  Minus,
  MoveVertical,
  FileX2,
  BarChart3,
  StickyNote,
  AlertTriangle,
  ListChecks,
  ScrollText,
  ShieldQuestion,
  Heading,
} from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";

export type Align = "left" | "center" | "right" | "justify";
export type SectionType = "summary" | "notes" | "attention" | "byArea" | "log" | "scope";
export type BlockType =
  | "logos"
  | "title"
  | "info"
  | "heading"
  | "text"
  | "callout"
  | "table"
  | "signature"
  | "divider"
  | "spacer"
  | "pagebreak"
  | SectionType;

type Base = { id: string };
type Sp = { before: number; after: number };
export type Block = Base &
  (
    | ({ type: "logos"; app: boolean; uni: boolean; height: number; align: Align } & Sp)
    | ({
        type: "title";
        size: number;
        align: Align;
        showOrganization: boolean;
        showTitle: boolean;
      } & Sp)
    | ({
        type: "info";
        align: Align;
        showDate: boolean;
        showPreparedBy: boolean;
        showTarget: boolean;
        showFocus: boolean;
      } & Sp)
    | ({ type: "heading"; text: string; level: "1" | "2"; align: Align; color?: string } & Sp)
    | ({
        type: "text";
        text: string;
        align: Align;
        size: number;
        bold: boolean;
        italic: boolean;
        color?: string;
      } & Sp)
    | ({ type: "callout"; text: string; fill?: string; color?: string; align: Align } & Sp)
    | ({ type: "table"; header: boolean; rows: string[][] } & Sp)
    | ({ type: "signature"; labels: string[] } & Sp)
    | ({ type: "divider"; color?: string; thickness: number } & Sp)
    | { type: "spacer"; height: number }
    | { type: "pagebreak" }
    | { type: SectionType; heading: string; showHeading: boolean }
  );

export type ReportStyle = {
  lang: "en" | "so" | "ar";
  primary: string;
  accent: string;
  font: string;
  baseSize: number;
  pageSize: "A4" | "Letter";
  margin: number;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  stripedTables: boolean;
  blocks: Block[];
};
export type Template = { id: string; name: string; style: ReportStyle };

export const newId = () => `b-${Math.random().toString(36).slice(2, 9)}`;
const sp = { before: 0, after: 6 };

export function makeBlock(type: BlockType): Block {
  const id = newId();
  switch (type) {
    case "logos":
      return { id, type, app: true, uni: true, height: 1.1, align: "left", ...sp };
    case "title":
      return { id, type, size: 26, align: "left", showOrganization: true, showTitle: true, ...sp };
    case "info":
      return {
        id,
        type,
        align: "left",
        showDate: true,
        showPreparedBy: true,
        showTarget: true,
        showFocus: true,
        ...sp,
      };
    case "heading":
      return { id, type, text: "Heading", level: "1", align: "left", ...sp };
    case "text":
      return {
        id,
        type,
        text: "Write your text here. You can use {organization}, {title}, {date}.",
        align: "left",
        size: 10.5,
        bold: false,
        italic: false,
        ...sp,
      };
    case "callout":
      return { id, type, text: "Important note", align: "left", ...sp };
    case "table":
      return {
        id,
        type,
        header: true,
        rows: [
          ["Item", "Details"],
          ["", ""],
          ["", ""],
        ],
        ...sp,
      };
    case "signature":
      return { id, type, labels: ["Prepared by", "Approved by"], ...sp };
    case "divider":
      return { id, type, thickness: 1.5, ...sp };
    case "spacer":
      return { id, type, height: 24 };
    case "pagebreak":
      return { id, type };
    default:
      return { id, type, heading: "", showHeading: true };
  }
}

export const DEFAULT_STYLE: ReportStyle = {
  lang: "en",
  primary: "14284B",
  accent: "C9A227",
  font: "Calibri",
  baseSize: 10.5,
  pageSize: "A4",
  margin: 0.76,
  headerText: "HAWLHAYE  |  Security Check-up",
  footerText: "Confidential",
  showPageNumbers: true,
  stripedTables: true,
  blocks: (
    [
      "logos",
      "title",
      "info",
      "summary",
      "notes",
      "attention",
      "byArea",
      "log",
      "scope",
    ] as BlockType[]
  ).map((t) => ({ ...makeBlock(t), id: `b-${t}` }) as Block),
};

export const CATALOG: {
  type: BlockType;
  icon: LucideIcon;
  group: "content" | "layout" | "results";
}[] = [
  { type: "heading", icon: Heading1, group: "content" },
  { type: "text", icon: Type, group: "content" },
  { type: "callout", icon: Quote, group: "content" },
  { type: "table", icon: Table2, group: "content" },
  { type: "signature", icon: PenLine, group: "content" },
  { type: "logos", icon: ImageIcon, group: "layout" },
  { type: "title", icon: Heading, group: "layout" },
  { type: "info", icon: Info, group: "layout" },
  { type: "divider", icon: Minus, group: "layout" },
  { type: "spacer", icon: MoveVertical, group: "layout" },
  { type: "pagebreak", icon: FileX2, group: "layout" },
  { type: "summary", icon: BarChart3, group: "results" },
  { type: "attention", icon: AlertTriangle, group: "results" },
  { type: "byArea", icon: ListChecks, group: "results" },
  { type: "notes", icon: StickyNote, group: "results" },
  { type: "log", icon: ScrollText, group: "results" },
  { type: "scope", icon: ShieldQuestion, group: "results" },
];

export const blockLabel = (type: BlockType) => `blk.${type}` as TranslationKey;
export const blockHint = (type: BlockType) => `blk.${type}.hint` as TranslationKey;
export const iconOf = (type: BlockType): LucideIcon =>
  CATALOG.find((c) => c.type === type)?.icon ?? Type;
