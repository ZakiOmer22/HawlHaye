import React from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card, Txt } from "../../components/ui";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";

export function PageHeader({
  eyebrow,
  icon,
  title,
  subtitle,
}: {
  eyebrow: string;
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
}) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icon ? <Ionicons name={icon} size={14} color={c.accent} /> : null}
        <Txt size={11} weight="800" tracking={0.2} upper color={c.accent}>
          {eyebrow}
        </Txt>
      </View>
      <Txt size={28} weight="900" style={{ marginTop: 4 }}>
        {title}
      </Txt>
      {subtitle ? (
        <Txt size={14} muted style={{ marginTop: 6 }}>
          {subtitle}
        </Txt>
      ) : null}
    </View>
  );
}

export function KpiCard({
  icon,
  label,
  value,
  color,
  sub,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | number;
  color?: string;
  sub?: string;
}) {
  const { palette: c } = usePrefs();
  const col = color ?? c.primary;
  return (
    <Card style={{ flex: 1, minWidth: "46%", padding: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <Ionicons name={icon} size={16} color={col} />
        <Txt
          size={10}
          weight="800"
          tracking={0.05}
          upper
          muted
          style={{ flex: 1 }}
          numberOfLines={2}
        >
          {label}
        </Txt>
      </View>
      <Txt size={26} weight="900" color={col}>
        {value}
      </Txt>
      {sub ? (
        <Txt size={11} muted style={{ marginTop: 4 }}>
          {sub}
        </Txt>
      ) : null}
    </Card>
  );
}

export function KpiGrid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{children}</View>;
}

export function Bar({ pct, color, height = 8 }: { pct: number; color: string; height?: number }) {
  const { palette: c } = usePrefs();
  return (
    <View
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: c.app,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: alpha(c.border, 0.6),
      }}
    >
      <View
        style={{
          height: "100%",
          width: `${Math.max(0, Math.min(100, pct))}%`,
          backgroundColor: color,
          borderRadius: height / 2,
        }}
      />
    </View>
  );
}

export function Notice({ tone, children }: { tone: "error" | "info"; children: React.ReactNode }) {
  const { palette: c } = usePrefs();
  const col = tone === "error" ? c.red : c.muted;
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 8,
        alignItems: "flex-start",
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: tone === "error" ? alpha("#EF4444", 0.2) : c.border,
        backgroundColor: tone === "error" ? alpha("#EF4444", 0.1) : c.panel,
      }}
    >
      <Ionicons
        name={tone === "error" ? "alert-circle-outline" : "information-circle-outline"}
        size={16}
        color={col}
        style={{ marginTop: 1 }}
      />
      <Txt size={14} weight="700" color={col} style={{ flex: 1 }}>
        {children}
      </Txt>
    </View>
  );
}
