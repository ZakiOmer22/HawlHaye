import React from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha, FONT } from "../../theme";
import { Txt } from "../../components/ui";

type IconName = keyof typeof Ionicons.glyphMap;

export function SectionHeader({ title, desc }: { title: string; desc?: string }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Txt size={18} weight="700">
        {title}
      </Txt>
      {desc ? (
        <Txt size={14} muted style={{ marginTop: 4 }}>
          {desc}
        </Txt>
      ) : null}
    </View>
  );
}

export function Divider() {
  const { palette: c } = usePrefs();
  return <View style={{ height: 1, backgroundColor: c.border, marginVertical: 20 }} />;
}

/** Label with icon above a control (web FormGroup). */
export function FormGroup({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: IconName;
  children: React.ReactNode;
}) {
  const { palette: c } = usePrefs();
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
        {icon ? <Ionicons name={icon} size={14} color={c.muted} /> : null}
        <Txt size={12} weight="800" tracking={0.1} upper muted>
          {label}
        </Txt>
      </View>
      {children}
    </View>
  );
}

export function Switch({
  value,
  onChange,
  danger,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  danger?: boolean;
  label: string;
}) {
  const { palette: c } = usePrefs();
  const on = danger ? c.redSoft : c.accent;
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
      style={{
        width: 44,
        height: 24,
        borderRadius: 12,
        backgroundColor: value ? on : c.border,
        justifyContent: "center",
        paddingHorizontal: 4,
        alignItems: value ? "flex-end" : "flex-start",
      }}
    >
      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: "#FFFFFF" }} />
    </Pressable>
  );
}

/** Web ToggleGroup: icon tile + title/desc + switch. */
export function ToggleGroup({
  title,
  desc,
  icon,
  checked,
  onChange,
  danger,
}: {
  title: string;
  desc: string;
  icon: IconName;
  checked: boolean;
  onChange: (v: boolean) => void;
  danger?: boolean;
}) {
  const { palette: c } = usePrefs();
  const tone = danger ? c.red : c.accent;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 16,
        padding: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: alpha(c.app, 0.5),
        marginBottom: 12,
      }}
    >
      <View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: alpha(tone, 0.1),
          }}
        >
          <Ionicons name={icon} size={18} color={tone} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt size={14} weight="700">
            {title}
          </Txt>
          <Txt size={12} muted style={{ marginTop: 4 }}>
            {desc}
          </Txt>
        </View>
      </View>
      <Switch value={checked} onChange={onChange} danger={danger} label={title} />
    </View>
  );
}

/** Compact checkbox row (title left, switch right) used inside designers. */
export function CheckRow({
  title,
  checked,
  onChange,
}: {
  title: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const { palette: c } = usePrefs();
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        minHeight: 44,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: alpha(c.app, 0.5),
        marginBottom: 8,
      }}
    >
      <Txt size={14} weight="700" style={{ flex: 1 }}>
        {title}
      </Txt>
      <Switch value={checked} onChange={onChange} label={title} />
    </Pressable>
  );
}

/** Segmented control (web monthly/yearly and alignment buttons). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (v: T) => void;
}) {
  const { palette: c } = usePrefs();
  return (
    <View
      style={{
        flexDirection: "row",
        alignSelf: "flex-start",
        padding: 4,
        gap: 4,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.app,
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={{
              minHeight: 36,
              paddingHorizontal: 12,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 6,
              backgroundColor: on ? c.accent : "transparent",
            }}
          >
            {o.icon ? (
              <Ionicons name={o.icon} size={16} color={on ? c.accentText : c.secondary} />
            ) : null}
            {o.label ? (
              <Txt size={12} weight="700" color={on ? c.accentText : c.secondary}>
                {o.label}
              </Txt>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const HEX6 = /^#[0-9A-Fa-f]{6}$/;
export const isHex6 = (v: string) => HEX6.test(v);

/** Colour input: swatch + hex text (no native colour wheel on mobile), with optional palette. */
export function ColorInput({
  value,
  onChange,
  withHash = true,
  palette,
}: {
  value: string;
  onChange: (v: string) => void;
  withHash?: boolean;
  palette?: string[];
}) {
  const { palette: c } = usePrefs();
  const full = withHash ? value : `#${value}`;
  const ok = isHex6(full);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: ok ? full : c.app,
          }}
        />
        <HexText value={value} onChange={onChange} withHash={withHash} />
      </View>
      {palette ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {palette.map((p) => (
            <Pressable
              key={p}
              accessibilityLabel={p}
              onPress={() => onChange(withHash ? p : p.slice(1))}
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                backgroundColor: p,
                borderWidth: full.toUpperCase() === p.toUpperCase() ? 2 : 1,
                borderColor: full.toUpperCase() === p.toUpperCase() ? c.accent : c.border,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function HexText({
  value,
  onChange,
  withHash,
}: {
  value: string;
  onChange: (v: string) => void;
  withHash: boolean;
}) {
  const { palette: c } = usePrefs();
  return (
    <TextInput
      value={value}
      autoCapitalize="characters"
      autoCorrect={false}
      maxLength={withHash ? 7 : 6}
      onChangeText={(v) => {
        const clean = v.replace(/[^0-9a-fA-F#]/g, "").toUpperCase();
        if (withHash) {
          const body = clean.replace(/#/g, "").slice(0, 6);
          onChange(`#${body}`);
        } else onChange(clean.replace(/#/g, "").slice(0, 6));
      }}
      style={{
        flex: 1,
        backgroundColor: c.app,
        color: c.primary,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: 12,
        paddingVertical: 11,
        paddingHorizontal: 16,
        fontSize: 16,
        fontFamily: FONT["700"],
      }}
    />
  );
}

/** Uppercase label above plain content (non-input). */
export function Label({ children }: { children: React.ReactNode }) {
  return (
    <Txt size={12} weight="800" tracking={0.1} upper muted style={{ marginBottom: 8 }}>
      {children}
    </Txt>
  );
}

/** Numeric field that keeps what you type and commits a clamped value when editing ends. */
export function NumField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => setText(String(value)), [value]);
  const commit = (raw: string) => {
    const n = Number(raw.replace(",", "."));
    onChange(Math.min(max, Math.max(min, Number.isFinite(n) && raw !== "" ? n : min)));
  };
  return (
    <View style={{ flex: 1 }}>
      <Label>{label}</Label>
      <TextField
        value={text}
        onChangeText={(v) => {
          setText(v);
          const n = Number(v.replace(",", "."));
          if (v !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(n);
        }}
        onEndEditing={() => commit(text)}
        keyboardType="decimal-pad"
      />
    </View>
  );
}

/** Plain bordered input (no label / margin) for dense editors. */
export function TextField(props: TextInputProps) {
  const { palette: c } = usePrefs();
  return (
    <TextInput
      placeholderTextColor={c.faint}
      {...props}
      style={[
        {
          backgroundColor: c.app,
          color: c.primary,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 12,
          paddingVertical: 10,
          paddingHorizontal: 12,
          fontSize: 14,
          fontFamily: FONT["500"],
          minHeight: 44,
        },
        props.multiline && { minHeight: 96, textAlignVertical: "top" },
        props.style,
      ]}
    />
  );
}
