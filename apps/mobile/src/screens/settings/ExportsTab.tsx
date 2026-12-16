import { Pressable, View } from "react-native";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { Button, Card, Field, Txt } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import { DEFAULT_LOOK, type AppConfig, type ExportLook } from "../../api/settings";
import { CheckRow, ColorInput, FormGroup, Label, SectionHeader } from "./shared";

const PRESETS = [
  { name: "Navy & Gold", primary: "#0F172A", accent: "#E8BC69" },
  { name: "Emerald", primary: "#064E3B", accent: "#34D399" },
  { name: "Royal blue", primary: "#1E3A8A", accent: "#60A5FA" },
  { name: "Teal", primary: "#134E4A", accent: "#2DD4BF" },
  { name: "Burgundy", primary: "#7F1D1D", accent: "#FBBF24" },
  { name: "Graphite", primary: "#111827", accent: "#9CA3AF" },
];
const FONTS = ["Calibri", "Arial", "Segoe UI", "Cambria", "Tahoma", "Verdana", "Times New Roman"];

function onColor(hex: string): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return "#FFFFFF";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#1F2937" : "#FFFFFF";
}

export function ExportsTab({
  config,
  onChange,
  organization,
}: {
  config: AppConfig;
  onChange: (next: AppConfig) => void;
  organization: string;
}) {
  const { palette: c, t } = usePrefs();
  const v = config.export;
  const set = <K extends keyof ExportLook>(k: K, val: ExportLook[K]) =>
    onChange({ ...config, export: { ...v, [k]: val } });
  const rows = [
    ["T-101", "Lab equipment inventory", "Completed", "#D1FAE5", "#047857"],
    ["T-102", "Exam timetable draft", "In review", "#DBEAFE", "#1D4ED8"],
    ["T-103", "Server room cooling", "Blocked", "#FEE2E2", "#B91C1C"],
  ];
  const full = /^#[0-9A-Fa-f]{6}$/.test(v.primary) ? v.primary : "#0F172A";
  const acc = /^#[0-9A-Fa-f]{6}$/.test(v.accent) ? v.accent : "#E8BC69";
  return (
    <View>
      <SectionHeader title={t("xl.title")} desc={t("xl.desc")} />
      <Label>{t("xl.presets")}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
        {PRESETS.map((p) => {
          const on = v.primary === p.primary && v.accent === p.accent;
          return (
            <Pressable
              key={p.name}
              onPress={() =>
                onChange({ ...config, export: { ...v, primary: p.primary, accent: p.accent } })
              }
              accessibilityRole="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 40,
                paddingHorizontal: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? alpha(c.accent, 0.1) : c.app,
              }}
            >
              <View
                style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: p.primary }}
              />
              <View style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: p.accent }} />
              <Txt size={12} weight="700">
                {p.name}
              </Txt>
            </Pressable>
          );
        })}
      </View>

      <FormGroup label={t("xl.primary")}>
        <View style={{ marginBottom: 16 }}>
          <ColorInput value={v.primary} onChange={(x) => set("primary", x)} />
        </View>
      </FormGroup>
      <FormGroup label={t("xl.accent")}>
        <View style={{ marginBottom: 16 }}>
          <ColorInput value={v.accent} onChange={(x) => set("accent", x)} />
        </View>
      </FormGroup>

      <Label>{t("xl.font")}</Label>
      <View style={{ flexDirection: "row", marginBottom: 16 }}>
        <SelectField
          value={v.font}
          onChange={(x) => set("font", x)}
          options={FONTS.map((f) => ({ value: f, label: f }))}
        />
      </View>
      <Label>{t("xl.size")}</Label>
      <View style={{ flexDirection: "row", marginBottom: 16 }}>
        <SelectField
          value={String(v.fontSize)}
          onChange={(x) => set("fontSize", Number(x))}
          options={[9, 10, 11, 12, 13].map((n) => ({ value: String(n), label: `${n} pt` }))}
        />
      </View>
      <Label>{t("xl.borders")}</Label>
      <View style={{ flexDirection: "row", marginBottom: 16 }}>
        <SelectField<ExportLook["borders"]>
          value={v.borders}
          onChange={(x) => set("borders", x)}
          options={[
            { value: "none", label: t("xl.borders.none") },
            { value: "light", label: t("xl.borders.light") },
            { value: "grid", label: t("xl.borders.grid") },
          ]}
        />
      </View>
      <FormGroup label={t("xl.footer")}>
        <Field
          value={v.footerText}
          maxLength={120}
          placeholder={t("xl.footer.ph")}
          onChangeText={(x) => set("footerText", x)}
        />
      </FormGroup>

      <CheckRow
        title={t("xl.cover")}
        checked={v.coverSheet}
        onChange={(x) => set("coverSheet", x)}
      />
      <CheckRow
        title={t("xl.banner")}
        checked={v.titleBanner}
        onChange={(x) => set("titleBanner", x)}
      />
      <CheckRow
        title={t("xl.striped")}
        checked={v.stripedRows}
        onChange={(x) => set("stripedRows", x)}
      />
      <CheckRow
        title={t("xl.freeze")}
        checked={v.freezeHeader}
        onChange={(x) => set("freezeHeader", x)}
      />
      <CheckRow
        title={t("xl.filter")}
        checked={v.autoFilter}
        onChange={(x) => set("autoFilter", x)}
      />
      <CheckRow
        title={t("xl.landscape")}
        checked={v.landscape}
        onChange={(x) => set("landscape", x)}
      />
      <CheckRow
        title={t("xl.rtl")}
        checked={v.rightToLeft}
        onChange={(x) => set("rightToLeft", x)}
      />

      <View style={{ marginTop: 8, marginBottom: 20 }}>
        <Button
          small
          variant="secondary"
          icon="refresh"
          title={t("xl.reset")}
          onPress={() => onChange({ ...config, export: DEFAULT_LOOK })}
        />
      </View>

      <Label>{t("xl.preview")}</Label>
      <Card style={{ padding: 0, overflow: "hidden", backgroundColor: "#FFFFFF" }}>
        <View
          style={{
            padding: 12,
            backgroundColor: v.titleBanner ? full : "transparent",
            flexDirection: v.rightToLeft ? "row-reverse" : "row",
          }}
        >
          <View>
            <Txt size={16} weight="700" color={v.titleBanner ? onColor(full) : full}>
              {t("xl.sample.sheet1")}
            </Txt>
            <Txt size={11} color={v.titleBanner ? onColor(full) : full}>
              {organization || "HAWLHAYE"}
            </Txt>
          </View>
        </View>
        <View style={{ height: 3, backgroundColor: acc }} />
        {rows.map((r, i) => (
          <View
            key={r[0]}
            style={{
              flexDirection: v.rightToLeft ? "row-reverse" : "row",
              alignItems: "center",
              padding: 8,
              gap: 8,
              backgroundColor: v.stripedRows && i % 2 === 1 ? alpha(full, 0.05) : "transparent",
              borderBottomWidth: v.borders === "none" ? 0 : 1,
              borderBottomColor: v.borders === "grid" ? "#CBD5E1" : "#E5E7EB",
            }}
          >
            <Txt size={v.fontSize + 1} color="#1F2937" style={{ width: 52 }}>
              {r[0]}
            </Txt>
            <Txt size={v.fontSize + 1} color="#1F2937" style={{ flex: 1 }} numberOfLines={1}>
              {r[1]}
            </Txt>
            <View style={{ backgroundColor: r[3], paddingHorizontal: 6, paddingVertical: 2 }}>
              <Txt size={v.fontSize} weight="700" color={r[4]}>
                {r[2]}
              </Txt>
            </View>
          </View>
        ))}
      </Card>
      <Txt size={12} muted style={{ marginTop: 8 }}>
        {t("xl.note")}
      </Txt>
    </View>
  );
}
