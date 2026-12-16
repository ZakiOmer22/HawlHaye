import { View } from "react-native";
import { usePrefs } from "../../prefs";
import { Field } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import type { AppConfig, DateFormat } from "../../api/settings";
import { Divider, FormGroup, SectionHeader } from "./shared";
import { Txt } from "../../components/ui";

export function OrganizationTab({
  value,
  onChange,
}: {
  value: AppConfig;
  onChange: (next: AppConfig) => void;
}) {
  const { t } = usePrefs();
  const org = (k: keyof AppConfig["organization"], v: string) =>
    onChange({ ...value, organization: { ...value.organization, [k]: v } });
  return (
    <View>
      <SectionHeader title={t("hub.org.title")} desc={t("hub.org.desc")} />
      <FormGroup label={t("hub.org.short")} icon="business-outline">
        <Field
          maxLength={40}
          value={value.organization.shortName}
          onChangeText={(v) => org("shortName", v)}
        />
      </FormGroup>
      <FormGroup label={t("hub.org.country")} icon="globe-outline">
        <Field
          maxLength={60}
          value={value.organization.country}
          onChangeText={(v) => org("country", v)}
        />
      </FormGroup>
      <FormGroup label={t("hub.org.address")} icon="location-outline">
        <Field
          maxLength={200}
          value={value.organization.address}
          onChangeText={(v) => org("address", v)}
        />
      </FormGroup>
      <FormGroup label={t("hub.org.phone")} icon="call-outline">
        <Field
          maxLength={40}
          keyboardType="phone-pad"
          value={value.organization.phone}
          onChangeText={(v) => org("phone", v)}
        />
      </FormGroup>
      <FormGroup label={t("hub.org.website")} icon="globe-outline">
        <Field
          maxLength={200}
          placeholder="https://"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          value={value.organization.website}
          onChangeText={(v) => org("website", v)}
        />
      </FormGroup>

      <Divider />
      <SectionHeader title={t("hub.region.title")} desc={t("hub.region.desc")} />
      <FormGroup label={t("hub.region.date")} icon="calendar-outline">
        <View style={{ marginBottom: 12, flexDirection: "row" }}>
          <SelectField<DateFormat>
            value={value.regional.dateFormat}
            onChange={(v) => onChange({ ...value, regional: { ...value.regional, dateFormat: v } })}
            options={[
              { value: "YMD", label: "2026-12-31 (year-month-day)" },
              { value: "DMY", label: "31/12/2026 (day/month/year)" },
              { value: "MDY", label: "12/31/2026 (month/day/year)" },
            ]}
          />
        </View>
      </FormGroup>
      <Txt size={12} muted>
        {t("hub.region.note")}
      </Txt>
    </View>
  );
}
