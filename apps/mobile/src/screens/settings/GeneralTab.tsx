import { Image, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { API_URL } from "../../config";
import { usePrefs } from "../../prefs";
import { Button, Field } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import type { SystemSettings } from "../../api/settings";
import { ColorInput, Divider, FormGroup, SectionHeader } from "./shared";

const TIMEZONES = [
  { value: "Africa/Mogadishu", label: "Africa/Mogadishu (EAT)" },
  { value: "UTC", label: "UTC" },
  { value: "Europe/London", label: "Europe/London" },
  { value: "America/New_York", label: "America/New_York" },
];

const SWATCHES = ["#E8BC69", "#0F172A", "#1E3A8A", "#064E3B", "#7F1D1D", "#7C3AED", "#0EA5E9"];

/** Same rule as the web: only https URLs or same-origin paths are shown as the logo. */
function logoSource(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith("https://")) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return `${API_URL}${url}`;
  return undefined;
}

export function GeneralTab({
  data,
  setData,
  uploading,
  onPickLogo,
}: {
  data: SystemSettings;
  setData: (d: SystemSettings) => void;
  uploading: boolean;
  onPickLogo: () => void;
}) {
  const { palette: c } = usePrefs();
  const src = logoSource(data.logoUrl);
  return (
    <View>
      <SectionHeader
        title="Institution Details"
        desc="Core identity and branding for the platform."
      />
      <FormGroup label="University Name" icon="business-outline">
        <Field
          value={data.universityName}
          onChangeText={(v) => setData({ ...data, universityName: v })}
        />
      </FormGroup>
      <FormGroup label="Support Email" icon="mail-outline">
        <Field
          value={data.supportEmail}
          onChangeText={(v) => setData({ ...data, supportEmail: v })}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </FormGroup>
      <FormGroup label="Timezone" icon="globe-outline">
        <View style={{ marginBottom: 16, flexDirection: "row" }}>
          <SelectField
            value={data.timezone as string}
            onChange={(v) => setData({ ...data, timezone: v })}
            options={
              TIMEZONES.some((z) => z.value === data.timezone)
                ? TIMEZONES
                : [...TIMEZONES, { value: data.timezone, label: data.timezone }]
            }
          />
        </View>
      </FormGroup>

      <Divider />
      <SectionHeader title="Branding" desc="Customize the look and feel of the app." />
      <FormGroup label="App Logo" icon="image-outline">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 16 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.app,
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            {src ? (
              <Image
                source={{ uri: src }}
                accessibilityLabel="Logo"
                style={{ width: "100%", height: "100%", padding: 4 }}
                resizeMode="contain"
              />
            ) : (
              <Ionicons name="image-outline" size={24} color={c.muted} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Button
              small
              variant="secondary"
              icon="cloud-upload-outline"
              title={uploading ? "Uploading..." : "Upload File"}
              busy={uploading}
              onPress={onPickLogo}
            />
          </View>
        </View>
        <Field
          icon="link-outline"
          placeholder="Or paste an image URL (works on Render)"
          value={data.logoUrl ?? ""}
          onChangeText={(v) => setData({ ...data, logoUrl: v })}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </FormGroup>

      <FormGroup label="Primary Color" icon="color-palette-outline">
        <ColorInput
          value={data.primaryColor || "#e8bc69"}
          onChange={(v) => setData({ ...data, primaryColor: v })}
          palette={SWATCHES}
        />
      </FormGroup>
    </View>
  );
}
