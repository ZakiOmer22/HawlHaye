import type { HelpArticle, HelpCategory } from "../../api/support";
import type { Ionicons } from "@expo/vector-icons";

export type { HelpArticle, HelpCategory };

/** Same allow-list as web lib/safe-url.ts safeEmbedUrl. */
const EMBED_HOSTS = [
  "www.youtube.com",
  "www.youtube-nocookie.com",
  "youtube.com",
  "player.vimeo.com",
];

export function safeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /^https:\/\/([^/?#:]+)/i.exec(url.trim());
  if (m && EMBED_HOSTS.includes(m[1].toLowerCase())) return url.trim();
  return null;
}
export const isHttpUrl = (u: string | null | undefined): u is string =>
  !!u && /^https?:\/\//i.test(u.trim());

/** Web renders lucide icons by name; map the names the help content uses to Ionicons. */
const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Rocket: "rocket-outline",
  Zap: "flash-outline",
  Kanban: "albums-outline",
  LayoutDashboard: "grid-outline",
  Users: "people-outline",
  User: "person-outline",
  Shield: "shield-outline",
  ShieldCheck: "shield-checkmark-outline",
  Lock: "lock-closed-outline",
  Key: "key-outline",
  KeyRound: "key-outline",
  Settings: "settings-outline",
  Bell: "notifications-outline",
  FileText: "document-text-outline",
  File: "document-outline",
  BarChart: "bar-chart-outline",
  BarChart3: "bar-chart-outline",
  PieChart: "pie-chart-outline",
  LifeBuoy: "help-buoy-outline",
  HelpCircle: "help-circle-outline",
  Mail: "mail-outline",
  Calendar: "calendar-outline",
  Clock: "time-outline",
  CheckSquare: "checkbox-outline",
  CheckCircle: "checkmark-circle-outline",
  ListChecks: "checkbox-outline",
  ClipboardList: "clipboard-outline",
  Search: "search-outline",
  Building: "business-outline",
  Building2: "business-outline",
  Folder: "folder-outline",
  Tag: "pricetag-outline",
  Tags: "pricetags-outline",
  Globe: "globe-outline",
  Smartphone: "phone-portrait-outline",
  Activity: "pulse-outline",
  Send: "send-outline",
  MessageSquare: "chatbubble-outline",
  Star: "star-outline",
  Info: "information-circle-outline",
  AlertTriangle: "warning-outline",
  Wrench: "construct-outline",
  GitBranch: "git-branch-outline",
  Share2: "share-social-outline",
  BookOpen: "book-outline",
};
export function helpIcon(name?: string | null): keyof typeof Ionicons.glyphMap {
  return (name && ICONS[name]) || "book-outline";
}

export type Inline = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  href?: string;
};
export type Block =
  | { kind: "p"; inlines: Inline[] }
  | { kind: "h"; level: number; inlines: Inline[] }
  | { kind: "li"; inlines: Inline[]; marker: string; depth: number }
  | { kind: "quote"; inlines: Inline[] }
  | { kind: "pre"; text: string }
  | { kind: "img"; src: string }
  | { kind: "hr" };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  bull: "•",
  rarr: "→",
};
function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const BLOCK_TAGS = new Set([
  "p",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "blockquote",
  "pre",
  "ul",
  "ol",
  "img",
  "hr",
  "br",
  "table",
  "tr",
  "section",
  "article",
]);
const SKIP_TAGS = new Set(["script", "style", "iframe", "object", "embed", "form"]);

/** Minimal sanitising HTML -> blocks parser (scripts/styles/iframes dropped, like SafeHtml on web). */
export function parseHtml(html: string): Block[] {
  const blocks: Block[] = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let cur: Inline[] = [];
  let curKind: "p" | "h" | "li" | "quote" = "p";
  let level = 2;
  let marker = "•";
  let bold = 0;
  let italic = 0;
  let code = 0;
  let href: string | undefined;
  let skip = 0;
  let pre = false;
  let preText = "";
  const lists: { ordered: boolean; n: number }[] = [];
  let liMarker: string | null = null;

  const flush = () => {
    const joined = cur
      .map((i) => i.text)
      .join("")
      .trim();
    if (joined) {
      if (curKind === "h") blocks.push({ kind: "h", level, inlines: trimInlines(cur) });
      else if (curKind === "li")
        blocks.push({
          kind: "li",
          inlines: trimInlines(cur),
          marker,
          depth: Math.max(0, lists.length - 1),
        });
      else if (curKind === "quote") blocks.push({ kind: "quote", inlines: trimInlines(cur) });
      else blocks.push({ kind: "p", inlines: trimInlines(cur) });
    }
    cur = [];
  };

  let m: RegExpExecArray | null;
  while ((m = re.exec(html ?? "")) !== null) {
    if (m[4] !== undefined) {
      if (skip) continue;
      if (pre) {
        preText += decode(m[4]);
        continue;
      }
      const text = decode(m[4].replace(/\s+/g, " "));
      if (text) cur.push({ text, bold: bold > 0, italic: italic > 0, code: code > 0, href });
      continue;
    }
    if (!m[2]) continue;
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrs = m[3] ?? "";
    if (SKIP_TAGS.has(tag)) {
      skip += closing ? -1 : attrs.trim().endsWith("/") ? 0 : 1;
      if (skip < 0) skip = 0;
      continue;
    }
    if (skip) continue;
    if (BLOCK_TAGS.has(tag) && tag !== "img" && tag !== "hr" && tag !== "br") {
      if (pre && tag === "pre" && closing) {
        if (preText.trim()) blocks.push({ kind: "pre", text: preText.replace(/\n+$/, "") });
        pre = false;
        preText = "";
        continue;
      }
      if (!pre) flush();
    }
    switch (tag) {
      case "strong":
      case "b":
        bold += closing ? -1 : 1;
        break;
      case "em":
      case "i":
        italic += closing ? -1 : 1;
        break;
      case "code":
        if (!pre) code += closing ? -1 : 1;
        break;
      case "a": {
        if (closing) href = undefined;
        else {
          const h = /href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i.exec(attrs);
          const url = h ? decode(h[1] ?? h[2] ?? "") : undefined;
          href = url && /^(https?:|mailto:)/i.test(url) ? url : undefined;
        }
        break;
      }
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        curKind = closing ? "p" : "h";
        level = Number(tag[1]);
        if (closing) {
          flush();
        }
        break;
      case "blockquote":
        curKind = closing ? "p" : "quote";
        break;
      case "ul":
      case "ol":
        if (closing) lists.pop();
        else lists.push({ ordered: tag === "ol", n: 0 });
        break;
      case "li":
        if (closing) {
          curKind = "p";
          liMarker = null;
        } else {
          const l = lists[lists.length - 1];
          if (l) l.n += 1;
          marker = l ? (l.ordered ? `${l.n}.` : "•") : "•";
          liMarker = marker;
          curKind = "li";
        }
        break;
      case "pre":
        if (!closing) {
          pre = true;
          preText = "";
        }
        break;
      case "br":
        cur.push({ text: "\n" });
        break;
      case "hr":
        flush();
        blocks.push({ kind: "hr" });
        break;
      case "img": {
        flush();
        const s = /src\s*=\s*"([^"]*)"|src\s*=\s*'([^']*)'/i.exec(attrs);
        const src = s ? decode(s[1] ?? s[2] ?? "") : "";
        if (/^https:\/\//i.test(src)) blocks.push({ kind: "img", src });
        break;
      }
      default:
        break;
    }
    if (closing && curKind !== "li" && curKind !== "quote" && curKind !== "h") curKind = "p";
  }
  flush();
  void liMarker;
  return blocks;
}

function trimInlines(list: Inline[]): Inline[] {
  const out = list.map((i) => ({ ...i }));
  if (out.length) out[0].text = out[0].text.replace(/^\s+/, "");
  if (out.length) out[out.length - 1].text = out[out.length - 1].text.replace(/\s+$/, "");
  return out.filter((i) => i.text !== "");
}

export function plainText(html: string): string {
  return parseHtml(html)
    .map((b) =>
      b.kind === "pre"
        ? b.text
        : b.kind === "img" || b.kind === "hr"
          ? ""
          : b.inlines.map((i) => i.text).join(""),
    )
    .join(" ");
}

export function readingTime(html: string): number {
  const words = plainText(html).split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}
