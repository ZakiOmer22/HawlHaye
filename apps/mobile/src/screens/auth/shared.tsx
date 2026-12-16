import React from "react";
import { Image, KeyboardAvoidingView, Platform, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen, Txt } from "../../components/ui";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import logoImg from "../../../assets/logo.png";

/** Same policy as the web's reset / change-password pages. */
export const POLICY = [
  { key: "len-min", test: (p: string) => p.length >= 12, label: "At least 12 characters" },
  { key: "len-max", test: (p: string) => p.length <= 128, label: "At most 128 characters" },
  { key: "upper", test: (p: string) => /[A-Z]/.test(p), label: "One uppercase letter" },
  { key: "lower", test: (p: string) => /[a-z]/.test(p), label: "One lowercase letter" },
  { key: "digit", test: (p: string) => /[0-9]/.test(p), label: "One digit" },
] as const;

export function Brand() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 32 }}>
      <Image source={logoImg} style={{ height: 48, width: 48 }} resizeMode="contain" />
      <View>
        <Txt size={20} weight="800" tracking={0.16}>
          HAWLHAYE
        </Txt>
        <Txt size={11} weight="700" tracking={0.2} upper muted>
          Work. Organised.
        </Txt>
      </View>
    </View>
  );
}

/** Full-page auth layout (logo, headline, content, institutional footer). */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  hideFooter,
  hideBrand,
  icon,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  hideFooter?: boolean;
  hideBrand?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { palette: c } = usePrefs();
  return (
    <Screen scroll>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ width: "100%", maxWidth: 448, alignSelf: "center", paddingTop: 16 }}>
          {hideBrand ? null : <Brand />}
          <View style={{ marginBottom: 32 }}>
            {icon ? (
              <View
                style={{
                  height: 56,
                  width: 56,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.panel,
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 16,
                }}
              >
                <Ionicons name={icon} size={28} color={c.accent} />
              </View>
            ) : null}
            <Txt size={30} weight="900">
              {title}
            </Txt>
            {subtitle ? (
              <Txt size={16} muted style={{ marginTop: 12, lineHeight: 24 }}>
                {subtitle}
              </Txt>
            ) : null}
          </View>
          {children}
          {footer ??
            (hideFooter ? null : (
              <Txt
                size={12}
                weight="500"
                color={c.faint}
                align="center"
                style={{ marginTop: 32, lineHeight: 24 }}
              >
                {
                  "Accounts are managed by the CECIT administrator.\nUnauthorized access is strictly prohibited."
                }
              </Txt>
            ))}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

export function StatusCard({
  tone,
  title,
  children,
  icon,
}: {
  tone: "ok" | "danger";
  title: string;
  children?: React.ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { palette: c } = usePrefs();
  const col = tone === "ok" ? c.emerald : c.red;
  return (
    <View
      accessibilityRole={tone === "danger" ? "alert" : undefined}
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: alpha(col, 0.2),
        backgroundColor: alpha(col, 0.1),
        paddingHorizontal: 20,
        paddingVertical: 16,
        gap: 4,
        alignItems: icon ? "center" : "stretch",
      }}
    >
      {icon ? <Ionicons name={icon} size={36} color={col} style={{ marginBottom: 6 }} /> : null}
      <Txt size={14} weight="700" color={col} align={icon ? "center" : undefined}>
        {title}
      </Txt>
      {children ? (
        <Txt size={14} color={alpha(col, 0.8)} align={icon ? "center" : undefined}>
          {children}
        </Txt>
      ) : null}
    </View>
  );
}

export function RuleList({ rules }: { rules: { key: string; label: string; ok: boolean }[] }) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ gap: 6, marginTop: -6, marginBottom: 16 }}>
      {rules.map((r) => (
        <View key={r.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              height: 16,
              width: 16,
              borderRadius: 8,
              borderWidth: 1,
              alignItems: "center",
              justifyContent: "center",
              borderColor: r.ok ? alpha(c.emerald, 0.4) : c.border,
              backgroundColor: r.ok ? alpha(c.emerald, 0.2) : c.app,
            }}
          >
            {r.ok ? <Ionicons name="checkmark" size={10} color={c.emerald} /> : null}
          </View>
          <Txt size={12} weight="500" color={r.ok ? c.emerald : c.faint}>
            {r.label}
          </Txt>
        </View>
      ))}
    </View>
  );
}
