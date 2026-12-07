// apps/api/src/lib/app-config.ts
// Extra app settings kept in system_settings.app_config: organization profile, regional format,
// the look of Excel exports, and the plan / billing details for the upcoming SaaS version.
import { z } from "zod";

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use a colour like #0F172A");
const short = (n: number) => z.string().trim().max(n);

export const EXPORT_FONTS = [
  "Calibri",
  "Arial",
  "Segoe UI",
  "Cambria",
  "Tahoma",
  "Verdana",
  "Times New Roman",
] as const;

export const exportStyleSchema = z.object({
  primary: hex.default("#0F172A"),
  accent: hex.default("#E8BC69"),
  font: z.enum(EXPORT_FONTS).default("Calibri"),
  fontSize: z.number().int().min(8).max(14).default(10),
  stripedRows: z.boolean().default(true),
  borders: z.enum(["none", "light", "grid"]).default("light"),
  coverSheet: z.boolean().default(true),
  freezeHeader: z.boolean().default(true),
  autoFilter: z.boolean().default(true),
  landscape: z.boolean().default(true),
  titleBanner: z.boolean().default(true),
  footerText: short(120).default(""),
  rightToLeft: z.boolean().default(false),
});

export const appConfigSchema = z
  .object({
    export: exportStyleSchema.prefault({}),
    organization: z
      .object({
        shortName: short(40).default(""),
        address: short(200).default(""),
        phone: short(40).default(""),
        website: short(200)
          .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Use an http(s) address")
          .default(""),
        country: short(60).default(""),
      })
      .prefault({}),
    regional: z.object({ dateFormat: z.enum(["YMD", "DMY", "MDY"]).default("YMD") }).prefault({}),
    billing: z
      .object({
        plan: z.enum(["FREE", "STANDARD", "PRO", "INSTITUTION"]).default("FREE"),
        cycle: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
        contactName: short(80).default(""),
        contactEmail: z.union([z.literal(""), z.string().trim().email().max(120)]).default(""),
        address: short(200).default(""),
        taxId: short(40).default(""),
      })
      .prefault({}),
  })
  .prefault({});

export type AppConfig = z.infer<typeof appConfigSchema>;

/** Read whatever is stored, falling back to the defaults if it is missing or damaged. */
export function parseAppConfig(raw: unknown): AppConfig {
  const r = appConfigSchema.safeParse(raw ?? {});
  return r.success ? r.data : appConfigSchema.parse({});
}
