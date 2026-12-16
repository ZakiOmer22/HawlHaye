import React, { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha, FONT } from "../../theme";
import { Banner, Button, Field, Modal, Txt } from "../../components/ui";
import { ApiError } from "../../api/client";

type IconName = keyof typeof Ionicons.glyphMap;

export function errText(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback;
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Page header: eyebrow + title + subtitle (+ action), like the web <header>. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ marginBottom: 16 }}>
      {eyebrow ? (
        <Txt size={11} weight="800" tracking={0.2} upper color={c.accent}>
          {eyebrow}
        </Txt>
      ) : null}
      <Txt size={28} weight="800" style={{ marginTop: 4 }}>
        {title}
      </Txt>
      {subtitle ? (
        <Txt size={14} color={c.secondary} style={{ marginTop: 6 }}>
          {subtitle}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: 14 }}>{action}</View> : null}
    </View>
  );
}

export function StatGrid({
  items,
}: {
  items: { icon: IconName; label: string; value: number | string; color: string }[];
}) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
      {items.map((s) => (
        <View
          key={s.label}
          style={{
            flexGrow: 1,
            flexBasis: "45%",
            backgroundColor: c.panel,
            borderColor: c.border,
            borderWidth: 1,
            borderRadius: 16,
            padding: 16,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <Ionicons name={s.icon} size={18} color={s.color} />
            <Txt size={10} weight="800" tracking={0.08} upper muted style={{ flexShrink: 1 }}>
              {s.label}
            </Txt>
          </View>
          <Txt size={28} weight="800" color={s.color}>
            {s.value}
          </Txt>
        </View>
      ))}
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
  return (
    <View style={{ justifyContent: "center", marginBottom: 12 }}>
      <Ionicons
        name="search"
        size={16}
        color={c.muted}
        style={{ position: "absolute", start: 14, zIndex: 1 }}
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.faint}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          backgroundColor: c.app,
          color: c.primary,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 12,
          paddingVertical: 11,
          paddingStart: 40,
          paddingEnd: value ? 40 : 14,
          fontSize: 15,
          fontFamily: FONT["500"],
        }}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={10}
          style={{ position: "absolute", end: 12 }}
          accessibilityLabel="Clear"
        >
          <Ionicons name="close-circle" size={18} color={c.faint} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Web tab strips -> horizontally scrolling chips. */
export function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
      style={{ flexGrow: 0 }}
    >
      {children}
    </ScrollView>
  );
}

export function StatusPill({
  label,
  tone,
  icon,
}: {
  label: string;
  tone: "ok" | "bad" | "off" | "warn";
  icon?: IconName;
}) {
  const { palette: c } = usePrefs();
  const col = { ok: c.emerald, bad: c.red, off: c.slate, warn: c.amber }[tone];
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        alignSelf: "flex-start",
        backgroundColor: alpha(col, 0.1),
        borderColor: alpha(col, 0.2),
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      {icon ? (
        <Ionicons name={icon} size={11} color={col} />
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: col }} />
      )}
      <Txt size={10} weight="700" tracking={0.05} upper color={col}>
        {label}
      </Txt>
    </View>
  );
}

/** One row in a "more actions" sheet (web actionBtnClass). */
export function ActionItem({
  icon,
  label,
  onPress,
  color,
  disabled,
  danger,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  danger?: boolean;
}) {
  const { palette: c } = usePrefs();
  const tint = danger ? c.red : (color ?? c.primary);
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 48,
        paddingHorizontal: 16,
        marginBottom: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: danger ? alpha(c.red, 0.25) : c.border,
        backgroundColor: pressed ? c.panelHover : danger ? alpha(c.red, 0.08) : c.app,
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Ionicons name={icon} size={18} color={tint} />
      <Txt size={14} weight="700" color={danger ? c.red : c.primary}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function SmallIconButton({
  icon,
  label,
  onPress,
  disabled,
  color,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  const { palette: c } = usePrefs();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={4}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: pressed ? c.panelHover : c.app,
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Ionicons name={icon} size={18} color={color ?? c.muted} />
    </Pressable>
  );
}

export function FormButtons({
  cancelLabel,
  onCancel,
  submitLabel,
  onSubmit,
  busy,
  disabled,
  icon,
  danger,
}: {
  cancelLabel: string;
  onCancel: () => void;
  submitLabel: string;
  onSubmit: () => void;
  busy?: boolean;
  disabled?: boolean;
  icon?: IconName;
  danger?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}>
      <Button
        title={cancelLabel}
        variant="secondary"
        small
        onPress={onCancel}
        style={{ flex: 1 }}
      />
      <Button
        title={submitLabel}
        variant={danger ? "dangerSolid" : "primary"}
        small
        icon={icon}
        busy={busy}
        disabled={disabled}
        onPress={onSubmit}
        style={{ flex: 1.4 }}
      />
    </View>
  );
}

export function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  const { palette: c } = usePrefs();
  return (
    <Txt size={11} weight="800" tracking={0.12} upper muted style={{ marginBottom: 8 }}>
      {children}
      {required ? (
        <Txt size={11} color={c.red}>
          {" *"}
        </Txt>
      ) : null}
    </Txt>
  );
}

/** Wrapping selectable options (web "pill buttons" in forms). */
export function OptionPills<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; icon?: IconName }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 14,
              minHeight: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: on ? c.accent : c.border,
              backgroundColor: on ? alpha(c.accent, 0.1) : c.app,
            }}
          >
            {o.icon ? <Ionicons name={o.icon} size={16} color={on ? c.accent : c.muted} /> : null}
            <Txt size={13} weight="700" color={on ? c.accent : c.muted}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ReasonSheet({
  visible,
  onClose,
  title,
  description,
  reasons,
  reasonLabel,
  customPlaceholder,
  noteLabel,
  notePlaceholder,
  submitLabel,
  cancelLabel,
  busy,
  error,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description: string;
  reasons: string[];
  reasonLabel: string;
  customPlaceholder: string;
  noteLabel: string;
  notePlaceholder: string;
  submitLabel: string;
  cancelLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (reason: string, note: string) => void;
}) {
  const { palette: c } = usePrefs();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (visible) {
      setReason("");
      setNote("");
    }
  }, [visible]);
  return (
    <Modal visible={visible} onClose={onClose} title={title} description={description}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Label required>{reasonLabel}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {reasons.map((r) => {
          const on = reason === r;
          return (
            <Pressable
              key={r}
              onPress={() => setReason(r)}
              accessibilityState={{ selected: on }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? alpha(c.accent, 0.1) : c.app,
              }}
            >
              <Txt size={12} weight="700" color={on ? c.accent : c.muted}>
                {r}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Field value={reason} onChangeText={setReason} placeholder={customPlaceholder} />
      <Label>{noteLabel}</Label>
      <Field
        value={note}
        onChangeText={setNote}
        placeholder={notePlaceholder}
        multiline
        numberOfLines={3}
      />
      <FormButtons
        cancelLabel={cancelLabel}
        onCancel={onClose}
        submitLabel={submitLabel}
        icon="ban"
        busy={busy}
        disabled={!reason.trim()}
        onSubmit={() => onSubmit(reason.trim(), note.trim())}
      />
    </Modal>
  );
}

export function DeleteSheet({
  visible,
  onClose,
  title,
  description,
  warning,
  subject,
  extra,
  confirmLabel,
  expected,
  submitLabel,
  cancelLabel,
  busy,
  error,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description: string;
  warning: string;
  subject: string;
  extra?: string;
  confirmLabel: string;
  expected: string;
  submitLabel: string;
  cancelLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
}) {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (visible) setTyped("");
  }, [visible]);
  return (
    <Modal visible={visible} onClose={onClose} title={title} description={description}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <DangerBox warning={warning} subject={subject} extra={extra} />
      <Label>{confirmLabel}</Label>
      <Field value={typed} onChangeText={setTyped} placeholder={expected} autoCapitalize="none" />
      <FormButtons
        cancelLabel={cancelLabel}
        onCancel={onClose}
        submitLabel={submitLabel}
        icon="trash-outline"
        danger
        busy={busy}
        disabled={typed !== expected}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}

export function DangerBox({
  warning,
  subject,
  extra,
}: {
  warning: string;
  subject: string;
  extra?: string;
}) {
  const { palette: c } = usePrefs();
  return (
    <View
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: alpha(c.red, 0.2),
        backgroundColor: alpha(c.red, 0.1),
        padding: 16,
        marginBottom: 16,
      }}
    >
      <Txt size={14} weight="700" color={c.red} style={{ marginBottom: 4 }}>
        {warning}
      </Txt>
      <Txt size={12} color={c.red}>
        {subject}
      </Txt>
      {extra ? (
        <Txt size={12} color={alpha(c.red, 0.8)} style={{ marginTop: 4 }}>
          {extra}
        </Txt>
      ) : null}
    </View>
  );
}

export function ListCard({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const { palette: c } = usePrefs();
  const base: ViewStyle = {
    backgroundColor: c.panel,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  };
  if (onPress)
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [base, pressed && { borderColor: alpha(c.accent, 0.5) }, style]}
      >
        {children}
      </Pressable>
    );
  return <View style={[base, style]}>{children}</View>;
}
