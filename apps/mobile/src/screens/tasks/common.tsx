import React, { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Skeleton, Txt } from "../../components/ui";
import type { MainStackParams } from "../../navigation/types";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { translateApiError } from "../../i18n/errors";
import { ApiError } from "../../api/client";
import type { TranslationKey } from "../../i18n";

export type Nav = NativeStackNavigationProp<MainStackParams>;
export const useNav = () => useNavigation<Nav>();

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Message for any thrown value, translated by error code like the web does. */
export function useErrText() {
  const { t } = usePrefs();
  return (e: unknown, fallback?: string): string => {
    if (e instanceof ApiError)
      return translateApiError((k: TranslationKey) => t(k), e.code, e.message);
    return fallback ?? t("error.generic");
  };
}

/** Page header: eyebrow, title, subtitle and an actions slot (the web's <header>). */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  right,
  below,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  below?: React.ReactNode;
}) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ marginBottom: 16, gap: 12 }}>
      <View>
        {eyebrow ? (
          <Txt size={11} weight="800" tracking={0.22} upper color={c.accent}>
            {eyebrow}
          </Txt>
        ) : null}
        <Txt size={28} weight="800" style={{ marginTop: 4 }}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt size={14} muted style={{ marginTop: 6 }}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{right}</View>
      ) : null}
      {below}
    </View>
  );
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  const { palette: c } = usePrefs();
  const [focus, setFocus] = useState(false);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 44,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: focus ? c.accent : c.border,
        backgroundColor: c.panel,
        paddingHorizontal: 12,
        gap: 8,
      }}
    >
      <Ionicons name="search" size={16} color={c.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{ flex: 1, color: c.primary, fontSize: 14, paddingVertical: 0 }}
      />
      {value ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={10} accessibilityRole="button">
          <Ionicons name="close" size={16} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Small bordered square button (the web's refresh button). */
export function SquareBtn({
  icon,
  onPress,
  label,
  busy,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  busy?: boolean;
}) {
  const { palette: c } = usePrefs();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={{
        width: 44,
        height: 44,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.panel,
        alignItems: "center",
        justifyContent: "center",
        opacity: busy ? 0.5 : 1,
      }}
    >
      <Ionicons name={icon} size={16} color={c.muted} />
    </Pressable>
  );
}

/** Rounded stat chip (web "N tasks" / "N Pending" badges). */
export function CountBadge({ value, label }: { value: number | string; label: string }) {
  const { palette: c } = usePrefs();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        alignSelf: "flex-start",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.panel,
        paddingHorizontal: 16,
        paddingVertical: 8,
      }}
    >
      <Txt size={15} weight="800" color={c.accent}>
        {value}
      </Txt>
      <Txt size={11} weight="700" tracking={0.05} upper muted>
        {label}
      </Txt>
    </View>
  );
}

export function AlertLine({ message }: { message: string }) {
  const { palette: c } = usePrefs();
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: alpha("#EF4444", 0.2),
        backgroundColor: alpha("#EF4444", 0.1),
        padding: 14,
        marginBottom: 16,
      }}
    >
      <Ionicons name="alert-circle-outline" size={18} color={c.red} />
      <Txt size={13} weight="700" color={c.red} style={{ flex: 1 }}>
        {message}
      </Txt>
    </View>
  );
}

export function ListSkeleton({ rows = 5, height = 96 }: { rows?: number; height?: number }) {
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} style={{ height, borderRadius: 16 }} />
      ))}
    </View>
  );
}

/** Mirrors apps/web/lib/permissions.ts (the server is the real gate). */
export const canCreateTasks = (role: string) => role === "DEAN" || role === "DEPUTY";
export const canDecideReview = (role: string) => role === "DEAN" || role === "DEPUTY";

/** Forward chevron that flips under RTL (the web uses rtl:rotate-180). */
export function Chevron({ size = 16 }: { size?: number }) {
  const { palette: c, isRtl } = usePrefs();
  return (
    <Ionicons
      name={isRtl ? "chevron-back" : "chevron-forward"}
      size={size}
      color={c.borderStrong}
    />
  );
}
