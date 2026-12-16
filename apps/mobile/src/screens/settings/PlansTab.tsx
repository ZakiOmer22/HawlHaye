import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { Button, Card, Field, Pill, Txt } from "../../components/ui";
import { PLANS, SettingsApi, type AppConfig, type PlanDef } from "../../api/settings";
import { FormGroup, Segmented } from "./shared";

function Meter({ label, used, max }: { label: string; used: number; max: number | null }) {
  const { palette: c, t } = usePrefs();
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const bar = pct >= 100 ? c.redSoft : pct >= 80 ? c.amber : c.emerald;
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
        <Txt size={14} weight="700">
          {label}
        </Txt>
        <Txt size={14} color={c.secondary}>
          {used} / {max ?? t("plan.unlimited")}
        </Txt>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border, overflow: "hidden" }}>
        <View
          style={{ height: 8, borderRadius: 4, backgroundColor: bar, width: `${max ? pct : 4}%` }}
        />
      </View>
    </View>
  );
}

const lim = (n: number | null, unit: string, unl: string) =>
  n === null ? unl : `${n.toLocaleString()}${unit}`;

export function PlansTab({
  value,
  onChange,
  universityName,
}: {
  value: AppConfig;
  onChange: (next: AppConfig) => void;
  universityName: string;
}) {
  const { palette: c, t } = usePrefs();
  const [usage, setUsage] = useState<{ users: number; offices: number } | null>(null);
  const b = value.billing;
  const setB = <K extends keyof AppConfig["billing"]>(k: K, v: AppConfig["billing"][K]) =>
    onChange({ ...value, billing: { ...b, [k]: v } });
  const plan: PlanDef = PLANS.find((p) => p.id === b.plan) ?? PLANS[0];
  const unl = t("plan.unlimited");

  useEffect(() => {
    let off = false;
    void SettingsApi.usageCounts().then((u) => {
      if (!off) setUsage(u);
    });
    return () => {
      off = true;
    };
  }, []);

  return (
    <View style={{ gap: 28 }}>
      <View
        style={{
          flexDirection: "row",
          gap: 12,
          padding: 16,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: alpha(c.accent, 0.3),
          backgroundColor: alpha(c.accent, 0.1),
        }}
      >
        <Ionicons name="sparkles-outline" size={18} color={c.accent} />
        <View style={{ flex: 1 }}>
          <Txt size={14} weight="700">
            {t("plan.preview.title")}
          </Txt>
          <Txt size={14} color={c.secondary} style={{ marginTop: 2 }}>
            {t("plan.preview.desc")}
          </Txt>
        </View>
      </View>

      <View>
        <Txt size={18} weight="700">
          {t("plan.title")}
        </Txt>
        <Txt size={14} muted style={{ marginTop: 4, marginBottom: 12 }}>
          {t("plan.desc")}
        </Txt>
        <Segmented
          value={b.cycle}
          onChange={(v) => setB("cycle", v)}
          options={[
            { value: "MONTHLY", label: t("plan.monthly") },
            { value: "YEARLY", label: t("plan.yearly") },
          ]}
        />
        <View style={{ gap: 12, marginTop: 16 }}>
          {PLANS.map((p) => {
            const on = p.id === b.plan;
            return (
              <Pressable
                key={p.id}
                onPress={() => setB("plan", p.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{
                  padding: 16,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? alpha(c.accent, 0.1) : alpha(c.app, 0.5),
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <Txt size={16} weight="800">
                    {t(`plan.${p.id}` as "plan.FREE")}
                  </Txt>
                  {on ? <Pill label={t("plan.current")} color={c.accent} /> : null}
                </View>
                <Txt size={12} color={c.secondary} style={{ marginTop: 4 }}>
                  {t(`plan.${p.id}.tag` as "plan.FREE.tag")}
                </Txt>
                <View style={{ marginTop: 12, gap: 4 }}>
                  {(
                    [
                      [t("plan.users"), lim(p.users, "", unl)],
                      [t("plan.offices"), lim(p.offices, "", unl)],
                      [t("plan.storage"), lim(p.storageGb, " GB", unl)],
                      [t("plan.tenants"), lim(p.tenants, "", unl)],
                      [t("plan.audit"), lim(p.auditDays, ` ${t("plan.days")}`, unl)],
                    ] as const
                  ).map(([k, val]) => (
                    <View key={k} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Txt size={14} color={c.secondary}>
                        {k}
                      </Txt>
                      <Txt size={14} weight="700">
                        {val}
                      </Txt>
                    </View>
                  ))}
                </View>
                {p.features.length > 0 ? (
                  <View
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTopWidth: 1,
                      borderTopColor: c.border,
                      gap: 6,
                    }}
                  >
                    {p.features.map((f) => (
                      <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Ionicons name="checkmark" size={14} color={c.emerald} />
                        <Txt size={12} color={c.secondary}>
                          {t(`plan.feat.${f}` as "plan.feat.export")}
                        </Txt>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <Card style={{ backgroundColor: alpha(c.app, 0.4) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Ionicons name="layers-outline" size={18} color={c.accent} />
          <Txt size={18} weight="700">
            {t("plan.usage")}
          </Txt>
        </View>
        {usage ? (
          <>
            <Meter label={t("plan.users")} used={usage.users} max={plan.users} />
            <Meter label={t("plan.offices")} used={usage.offices} max={plan.offices} />
          </>
        ) : (
          <Txt size={14} color={c.secondary}>
            {t("common.loading")}
          </Txt>
        )}
        <Txt size={12} color={c.secondary}>
          {t("plan.usage.note")}
        </Txt>
      </Card>

      <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="business-outline" size={18} color={c.accent} />
          <Txt size={18} weight="700">
            {t("plan.tenants.title")}
          </Txt>
        </View>
        <Txt size={14} muted style={{ marginTop: 4, marginBottom: 12 }}>
          {t("plan.tenants.desc")}
        </Txt>
        <Button
          small
          variant="secondary"
          icon="add"
          disabled
          title={`${t("plan.tenants.add")} · ${t("plan.soon")}`}
          onPress={() => undefined}
        />
        <Card style={{ marginTop: 12 }}>
          <Txt size={14} weight="700">
            {universityName}
          </Txt>
          <Txt size={12} color={c.secondary} style={{ marginTop: 4 }}>
            {t("plan.users")}: {usage?.users ?? "—"} · {t("plan.title")}:{" "}
            {t(`plan.${plan.id}` as "plan.FREE")}
          </Txt>
          <View style={{ marginTop: 8 }}>
            <Pill label={t("plan.tenants.active")} color={c.emerald} />
          </View>
        </Card>
      </View>

      <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Ionicons name="card-outline" size={18} color={c.accent} />
          <Txt size={18} weight="700">
            {t("plan.billing.title")}
          </Txt>
        </View>
        <FormGroup label={t("plan.billing.name")}>
          <Field
            maxLength={80}
            value={b.contactName}
            onChangeText={(v) => setB("contactName", v)}
          />
        </FormGroup>
        <FormGroup label={t("plan.billing.email")}>
          <Field
            maxLength={120}
            keyboardType="email-address"
            autoCapitalize="none"
            value={b.contactEmail}
            onChangeText={(v) => setB("contactEmail", v)}
          />
        </FormGroup>
        <FormGroup label={t("plan.billing.address")}>
          <Field maxLength={200} value={b.address} onChangeText={(v) => setB("address", v)} />
        </FormGroup>
        <FormGroup label={t("plan.billing.tax")}>
          <Field maxLength={40} value={b.taxId} onChangeText={(v) => setB("taxId", v)} />
        </FormGroup>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            padding: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: c.border,
          }}
        >
          <Ionicons name="document-text-outline" size={18} color={c.muted} />
          <Txt size={14} color={c.secondary} style={{ flex: 1 }}>
            {t("plan.invoices.empty")}
          </Txt>
        </View>
      </View>
    </View>
  );
}
