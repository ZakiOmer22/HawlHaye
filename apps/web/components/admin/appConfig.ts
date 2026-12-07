// apps/web/components/admin/appConfig.ts
// The extra app settings stored in system_settings.app_config (Organization, Region, Exports, Plan).
import { DEFAULT_LOOK, type ExportLook } from "./ExportDesigner";
import type { PlanId } from "./plans";

export interface AppConfig {
  export: ExportLook;
  organization: {
    shortName: string;
    address: string;
    phone: string;
    website: string;
    country: string;
  };
  regional: { dateFormat: "YMD" | "DMY" | "MDY" };
  billing: {
    plan: PlanId;
    cycle: "MONTHLY" | "YEARLY";
    contactName: string;
    contactEmail: string;
    address: string;
    taxId: string;
  };
}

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

/** Fill anything missing with the defaults so the screen never meets an undefined field. */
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
