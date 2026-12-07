"use client";

import { Building2, CalendarDays, Globe, MapPin, Phone } from "lucide-react";
import { usePreferences } from "@/lib/preferences";
import type { AppConfig } from "./appConfig";

const field =
  "w-full rounded-xl border border-border bg-app px-4 py-2.5 text-sm text-primary outline-none focus:border-accent";
const lab = "flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted";

export function OrgPanel({
  value,
  onChange,
}: {
  value: AppConfig;
  onChange: (next: AppConfig) => void;
}) {
  const { t } = usePreferences();
  const org = (k: keyof AppConfig["organization"], v: string) =>
    onChange({ ...value, organization: { ...value.organization, [k]: v } });
  const reg = <K extends keyof AppConfig["regional"]>(k: K, v: AppConfig["regional"][K]) =>
    onChange({ ...value, regional: { ...value.regional, [k]: v } });

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-primary">{t("hub.org.title")}</h2>
          <p className="mt-1 text-sm text-secondary">{t("hub.org.desc")}</p>
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <label className="space-y-2">
            <span className={lab}>
              <Building2 size={14} /> {t("hub.org.short")}
            </span>
            <input
              className={field}
              maxLength={40}
              value={value.organization.shortName}
              onChange={(e) => org("shortName", e.target.value)}
            />
          </label>
          <label className="space-y-2">
            <span className={lab}>
              <Globe size={14} /> {t("hub.org.country")}
            </span>
            <input
              className={field}
              maxLength={60}
              value={value.organization.country}
              onChange={(e) => org("country", e.target.value)}
            />
          </label>
          <label className="space-y-2 md:col-span-2">
            <span className={lab}>
              <MapPin size={14} /> {t("hub.org.address")}
            </span>
            <input
              className={field}
              maxLength={200}
              value={value.organization.address}
              onChange={(e) => org("address", e.target.value)}
            />
          </label>
          <label className="space-y-2">
            <span className={lab}>
              <Phone size={14} /> {t("hub.org.phone")}
            </span>
            <input
              className={field}
              maxLength={40}
              value={value.organization.phone}
              onChange={(e) => org("phone", e.target.value)}
            />
          </label>
          <label className="space-y-2">
            <span className={lab}>
              <Globe size={14} /> {t("hub.org.website")}
            </span>
            <input
              className={field}
              maxLength={200}
              placeholder="https://"
              value={value.organization.website}
              onChange={(e) => org("website", e.target.value)}
            />
          </label>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-primary">{t("hub.region.title")}</h2>
          <p className="mt-1 text-sm text-secondary">{t("hub.region.desc")}</p>
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <label className="space-y-2">
            <span className={lab}>
              <CalendarDays size={14} /> {t("hub.region.date")}
            </span>
            <select
              className={field}
              value={value.regional.dateFormat}
              onChange={(e) =>
                reg("dateFormat", e.target.value as AppConfig["regional"]["dateFormat"])
              }
            >
              <option value="YMD">2026-12-31 (year-month-day)</option>
              <option value="DMY">31/12/2026 (day/month/year)</option>
              <option value="MDY">12/31/2026 (month/day/year)</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-secondary">{t("hub.region.note")}</p>
      </section>
    </div>
  );
}
