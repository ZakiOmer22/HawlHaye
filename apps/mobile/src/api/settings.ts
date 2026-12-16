import { Linking, Platform } from "react-native";
import { API_URL } from "../config";
import { getItem } from "../lib/storage";
import { baseHeaders, data, request } from "./client";

/* ---------- Types (mirror apps/web admin/settings + components/admin) ---------- */

export type PlanId = "FREE" | "STANDARD" | "PRO" | "INSTITUTION";
export type DateFormat = "YMD" | "DMY" | "MDY";

export interface ExportLook {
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
  rightToLeft: boolean;
}

export interface AppConfig {
  export: ExportLook;
  organization: {
    shortName: string;
    address: string;
    phone: string;
    website: string;
    country: string;
  };
  regional: { dateFormat: DateFormat };
  billing: {
    plan: PlanId;
    cycle: "MONTHLY" | "YEARLY";
    contactName: string;
    contactEmail: string;
    address: string;
    taxId: string;
  };
}

export const DEFAULT_LOOK: ExportLook = {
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
  rightToLeft: false,
};

export const DEFAULT_APP_CONFIG: AppConfig = {
  export: DEFAULT_LOOK,
  organization: { shortName: "", address: "", phone: "", website: "", country: "" },
  regional: { dateFormat: "YMD" },
  billing: {
    plan: "FREE",
    cycle: "MONTHLY",
    contactName: "",
    contactEmail: "",
    address: "",
    taxId: "",
  },
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Fill anything missing with the defaults (same as web normalizeAppConfig). */
export function normalizeAppConfig(raw: unknown): AppConfig {
  const r: Obj = isObj(raw) ? raw : {};
  const d = DEFAULT_APP_CONFIG;
  return {
    export: { ...d.export, ...(isObj(r.export) ? r.export : {}) },
    organization: { ...d.organization, ...(isObj(r.organization) ? r.organization : {}) },
    regional: { ...d.regional, ...(isObj(r.regional) ? r.regional : {}) },
    billing: { ...d.billing, ...(isObj(r.billing) ? r.billing : {}) },
  } as AppConfig;
}

export interface SystemSettings {
  universityName: string;
  supportEmail: string;
  timezone: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  maintenanceMode: boolean;
  allowRegistration: boolean;
  emailNotifications: boolean;
  storageLimitMb: number;
  enforce2FA: boolean;
  maxLoginAttempts: number;
  sessionTimeout: number;
  pagePermissions?: Record<string, Record<string, boolean>>;
  appConfig?: unknown;
}

export type ScanArea = { id: string; label: string };
export type ScanStatus = "PASS" | "FAIL" | "WARN" | "INFO" | "SKIP";
export type ScanResult = {
  area: string;
  name: string;
  status: ScanStatus;
  detail: string;
  why?: string;
  fix?: string;
};
export type RunSummary = {
  id: string;
  status: "running" | "done" | "failed";
  startedAt: string;
  title: string;
  areas: string[];
  counts: { pass: number; fail: number; warn: number; info: number };
};
export type RunDetail = RunSummary & { log: string[]; results: ScanResult[] };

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

export type BackupFile = {
  name: string;
  day: string;
  kind: "database" | "uploads";
  sizeBytes: number;
  modifiedAt: string;
  encrypted: boolean;
  source: "app" | "server";
};
export type Backups = {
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
export type BackupCheck = { ok: boolean; detail: string };

export type PlanFeature = "export" | "designer" | "backups" | "sso" | "api" | "support";
export interface PlanDef {
  id: PlanId;
  users: number | null;
  offices: number | null;
  storageGb: number | null;
  tenants: number | null;
  auditDays: number | null;
  features: PlanFeature[];
}
export const PLANS: PlanDef[] = [
  { id: "FREE", users: 25, offices: 3, storageGb: 5, tenants: 1, auditDays: 30, features: [] },
  {
    id: "STANDARD",
    users: 100,
    offices: 10,
    storageGb: 25,
    tenants: 1,
    auditDays: 180,
    features: ["export", "backups"],
  },
  {
    id: "PRO",
    users: 500,
    offices: 50,
    storageGb: 100,
    tenants: 3,
    auditDays: 365,
    features: ["export", "designer", "backups", "api"],
  },
  {
    id: "INSTITUTION",
    users: null,
    offices: null,
    storageGb: 1024,
    tenants: null,
    auditDays: null,
    features: ["export", "designer", "backups", "api", "sso", "support"],
  },
];

/* ---------- Report designer defaults (web reportTypes.ts) ---------- */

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

export const BLOCK_GROUPS: { group: "content" | "layout" | "results"; types: BlockType[] }[] = [
  { group: "content", types: ["heading", "text", "callout", "table", "signature"] },
  { group: "layout", types: ["logos", "title", "info", "divider", "spacer", "pagebreak"] },
  { group: "results", types: ["summary", "attention", "byArea", "notes", "log", "scope"] },
];

/* ---------- File download (web blob; native opens the authenticated URL) ---------- */

export async function downloadFile(
  path: string,
  filename: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<boolean> {
  const method = init.method ?? "GET";
  if (Platform.OS !== "web") {
    if (method !== "GET") return false;
    try {
      await Linking.openURL(`${API_URL}/api/v1${path}`);
      return true;
    } catch {
      return false;
    }
  }
  try {
    const headers: Record<string, string> = { ...baseHeaders() };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    if (method === "POST") {
      const token = await getItem("hawl.csrf");
      if (token) headers["X-CSRF-Token"] = token;
    }
    const res = await fetch(`${API_URL}/api/v1${path}`, {
      method,
      credentials: "include",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (!res.ok) return false;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

/* ---------- Calls ---------- */

const json = (body: unknown) => ({ body });

export const SettingsApi = {
  get: () => data<SystemSettings>("/admin/settings"),
  save: (payload: Record<string, unknown>) =>
    request("/admin/settings", { method: "PUT", ...json(payload) }),
  uploadLogo: (form: FormData) =>
    data<{ logoUrl: string }>("/admin/settings/logo", { method: "POST", form }),

  areas: () => data<ScanArea[]>("/admin/security/areas"),
  scans: () => data<RunSummary[]>("/admin/security/scans"),
  scan: (id: string) => data<RunDetail>(`/admin/security/scans/${id}`),
  startScan: (body: {
    areas: string[];
    title: string;
    organization: string;
    preparedBy: string;
    notes: string;
    style: ReportStyle;
  }) => data<{ id: string }>("/admin/security/scans", { method: "POST", ...json(body) }),
  reportPath: (id: string, templateId = "") =>
    `/admin/security/scans/${id}/report.docx${templateId ? `?templateId=${encodeURIComponent(templateId)}` : ""}`,

  templates: () => data<Template[]>("/admin/security/templates"),
  createTemplate: (name: string, style: ReportStyle) =>
    data<Template>("/admin/security/templates", { method: "POST", ...json({ name, style }) }),
  updateTemplate: (id: string, name: string, style: ReportStyle) =>
    data<Template>(`/admin/security/templates/${id}`, { method: "PUT", ...json({ name, style }) }),
  deleteTemplate: (id: string) => request(`/admin/security/templates/${id}`, { method: "DELETE" }),

  backups: () => data<Backups>("/admin/security/backups"),
  backupNow: () => data<Backups>("/admin/security/backups", { method: "POST", ...json({}) }),
  verifyBackup: (day: string, name: string) =>
    data<BackupCheck>("/admin/security/backups/verify", {
      method: "POST",
      ...json({ day, name }),
    }),
  backupPath: (f: BackupFile) =>
    `/admin/security/backups/${f.day}/${encodeURIComponent(f.name)}/download`,

  usageCounts: async () => {
    const safe = <T>(p: Promise<T>) => p.catch(() => null);
    const [u, o, c] = await Promise.all([
      safe(data<unknown[]>("/users")),
      safe(data<unknown[]>("/offices?includeInactive=true")),
      safe(data<unknown[]>("/categories?includeInactive=true")),
    ]);
    return { users: u?.length ?? 0, offices: o?.length ?? 0, categories: c?.length ?? 0 };
  },
};
