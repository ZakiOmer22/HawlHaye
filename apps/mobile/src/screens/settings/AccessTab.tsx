import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { data as apiData, ApiError } from "../../api/client";
import { Banner, Txt } from "../../components/ui";
import { SectionHeader } from "./shared";

type Snapshot = {
  roles: { role: string; label: string }[];
  permissions: {
    key: string;
    group: string;
    label: string;
    locked: boolean;
    byRole: Record<string, { allowed: boolean; default: boolean }>;
  }[];
  features: { key: string; label: string; enabled: boolean }[];
};

/** Main Admin: switch parts of the system on/off and choose what each role may do. */
export function AccessTab() {
  const { palette: c } = usePrefs();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState("OFFICE_ADMIN");

  const load = useCallback(async () => {
    try {
      setSnap(await apiData<Snapshot>("/admin/access"));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load access settings.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async (path: string, method: "PUT" | "POST", body?: unknown) => {
    setBusy(true);
    try {
      setSnap(await apiData<Snapshot>(`/admin/access${path}`, { method, body }));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save the change.");
    } finally {
      setBusy(false);
    }
  };

  const groups = useMemo(
    () => (snap ? Array.from(new Set(snap.permissions.map((p) => p.group))) : []),
    [snap],
  );

  if (!snap) {
    return error ? <Banner tone="danger">{error}</Banner> : <ActivityIndicator color={c.accent} />;
  }

  const label = snap.roles.find((r) => r.role === role)?.label ?? role;
  const allowed = snap.permissions.filter((p) => p.byRole[role]?.allowed).length;
  const changedAny =
    snap.permissions.some((p) => Object.values(p.byRole).some((x) => x.allowed !== x.default)) ||
    snap.features.some((f) => !f.enabled);

  const Row = ({
    title,
    sub,
    on,
    locked,
    changed,
    onChange,
  }: {
    title: string;
    sub?: string;
    on: boolean;
    locked?: boolean;
    changed?: boolean;
    onChange: (v: boolean) => void;
  }) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: changed ? c.accent : alpha(c.accent, 0.25),
        backgroundColor: changed ? alpha(c.accent, 0.1) : alpha(c.accent, 0.04),
      }}
    >
      <View style={{ flex: 1 }}>
        <Txt size={14} weight="700">
          {title}
        </Txt>
        {sub ? (
          <Txt size={12} muted style={{ marginTop: 2 }}>
            {sub}
          </Txt>
        ) : null}
      </View>
      {locked ? (
        <Ionicons name="lock-closed" size={18} color={c.accent} />
      ) : (
        <Switch
          value={on}
          disabled={busy}
          onValueChange={onChange}
          trackColor={{ false: alpha(c.accent, 0.25), true: c.accent }}
          thumbColor={on ? c.accentText : "#CBD5E1"}
        />
      )}
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <SectionHeader
        title="Roles & Features"
        desc="Turn parts of the system on or off, then pick a role and choose what it can do. Changes apply within seconds."
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <Txt size={12} weight="800" tracking={0.2} upper color={c.accent}>
        Parts of the system
      </Txt>
      {snap.features.map((f) => (
        <Row
          key={f.key}
          title={f.label}
          sub={f.enabled ? "On" : "Off for everyone"}
          on={f.enabled}
          onChange={(v) => void send("/features", "PUT", { key: f.key, enabled: v })}
        />
      ))}

      <Txt size={12} weight="800" tracking={0.2} upper color={c.accent} style={{ marginTop: 8 }}>
        1. Choose a role
      </Txt>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {snap.roles.map((r) => {
          const active = r.role === role;
          return (
            <Pressable
              key={r.role}
              onPress={() => setRole(r.role)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 9,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? c.accent : alpha(c.accent, 0.3),
                backgroundColor: active ? c.accent : "transparent",
              }}
            >
              <Txt size={13} weight="800" color={active ? c.accentText : undefined}>
                {r.label}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
      <Txt size={13}>
        {label} can do {allowed} of {snap.permissions.length} things.
      </Txt>

      <Txt size={12} weight="800" tracking={0.2} upper color={c.accent}>
        2. Switch permissions
      </Txt>
      {groups.map((g) => (
        <View key={g} style={{ gap: 8 }}>
          <Txt size={11} weight="800" tracking={0.2} upper muted style={{ marginTop: 6 }}>
            {g}
          </Txt>
          {snap.permissions
            .filter((p) => p.group === g)
            .map((p) => {
              const x = p.byRole[role];
              const locked = p.locked && role === "ADMINISTRATOR";
              return (
                <Row
                  key={p.key}
                  title={p.label}
                  sub={
                    locked
                      ? "Always on for the Main Admin"
                      : x.allowed !== x.default
                        ? "Changed from default"
                        : undefined
                  }
                  on={x.allowed}
                  locked={locked}
                  changed={x.allowed !== x.default}
                  onChange={(v) =>
                    void send("/permissions", "PUT", { role, permission: p.key, allowed: v })
                  }
                />
              );
            })}
        </View>
      ))}

      <Pressable
        disabled={!changedAny || busy}
        onPress={() =>
          Alert.alert("Reset to defaults?", "Every role and feature goes back to the defaults.", [
            { text: "Cancel", style: "cancel" },
            { text: "Reset", style: "destructive", onPress: () => void send("/reset", "POST") },
          ])
        }
        style={{ alignSelf: "flex-start", opacity: changedAny ? 1 : 0.4, marginTop: 8 }}
      >
        <Txt size={13} weight="800" color={c.accent}>
          Reset to defaults
        </Txt>
      </Pressable>
    </View>
  );
}
