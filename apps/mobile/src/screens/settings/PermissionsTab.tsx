import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { Txt } from "../../components/ui";
import type { SystemSettings } from "../../api/settings";
import { SectionHeader } from "./shared";

export const PAGES: { key: string; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "/board", label: "Board", icon: "grid-outline" },
  { key: "/my-tasks", label: "My Tasks", icon: "checkbox-outline" },
  { key: "/delegations", label: "Delegations", icon: "file-tray-outline" },
  { key: "/review", label: "Review Queue", icon: "clipboard-outline" },
  { key: "/dashboard", label: "Dashboard", icon: "speedometer-outline" },
  { key: "/reports", label: "Analytics dashboard", icon: "bar-chart-outline" },
  { key: "/admin/users", label: "Users", icon: "people-outline" },
  { key: "/admin/offices", label: "Offices", icon: "business-outline" },
  { key: "/admin/categories", label: "Categories", icon: "pricetag-outline" },
  { key: "/admin/audit", label: "Audit Log", icon: "document-text-outline" },
  { key: "/support", label: "Support", icon: "ticket-outline" },
];

export const ROLES = [
  { key: "DEAN", label: "Dean" },
  { key: "DEPUTY", label: "Deputy" },
  { key: "FACULTY_COORDINATOR", label: "Faculty Coord." },
  { key: "LABS_COORDINATOR", label: "Labs Coord." },
  { key: "LAB_TECHNICIAN", label: "Lab Technician" },
  { key: "OFFICE_ADMIN", label: "Office Admin" },
];

function Check({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const { palette: c } = usePrefs();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      hitSlop={6}
      style={{
        width: 24,
        height: 24,
        borderRadius: 6,
        borderWidth: 1.5,
        borderColor: on ? c.accent : c.borderStrong,
        backgroundColor: on ? c.accent : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {on ? <Ionicons name="checkmark" size={16} color={c.accentText} /> : null}
    </Pressable>
  );
}

export function PermissionsTab({
  data,
  setData,
}: {
  data: SystemSettings;
  setData: (d: SystemSettings) => void;
}) {
  const { palette: c, t } = usePrefs();
  const perms = data.pagePermissions ?? {};

  const toggle = (role: string, page: string) =>
    setData({
      ...data,
      pagePermissions: {
        ...perms,
        [role]: { ...perms[role], [page]: !perms[role]?.[page] },
      },
    });
  const setAll = (role: string, value: boolean) => {
    const next: Record<string, boolean> = { ...perms[role] };
    for (const p of PAGES) next[p.key] = value;
    setData({ ...data, pagePermissions: { ...perms, [role]: next } });
  };

  return (
    <View>
      <SectionHeader
        title="Role Access Matrix"
        desc="Select which modules appear in the navigation bar for each role. Administrators always have full access."
      />
      <View style={{ gap: 12 }}>
        {ROLES.map((role) => {
          const count = PAGES.filter((p) => perms[role.key]?.[p.key]).length;
          return (
            <View
              key={role.key}
              style={{
                borderRadius: 16,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: alpha(c.app, 0.4),
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: 16,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                  backgroundColor: alpha(c.appSoft, 0.5),
                }}
              >
                <View>
                  <Txt size={14} weight="700">
                    {role.label}
                  </Txt>
                  <Txt size={12} muted style={{ marginTop: 2 }}>
                    {count} / {PAGES.length}
                  </Txt>
                </View>
                <View style={{ flexDirection: "row", gap: 16 }}>
                  <Pressable
                    onPress={() => setAll(role.key, true)}
                    hitSlop={10}
                    accessibilityRole="button"
                  >
                    <Txt size={11} weight="700" tracking={0.05} upper color={c.accent}>
                      {t("hub.perm.all")}
                    </Txt>
                  </Pressable>
                  <Pressable
                    onPress={() => setAll(role.key, false)}
                    hitSlop={10}
                    accessibilityRole="button"
                  >
                    <Txt size={11} weight="700" tracking={0.05} upper muted>
                      {t("hub.perm.none")}
                    </Txt>
                  </Pressable>
                </View>
              </View>
              {PAGES.map((page, i) => {
                const on = perms[role.key]?.[page.key] || false;
                return (
                  <Pressable
                    key={page.key}
                    onPress={() => toggle(role.key, page.key)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      minHeight: 48,
                      paddingHorizontal: 16,
                      borderTopWidth: i === 0 ? 0 : 1,
                      borderTopColor: c.border,
                    }}
                  >
                    <Ionicons name={page.icon} size={18} color={on ? c.accent : c.muted} />
                    <Txt size={14} weight="500" style={{ flex: 1 }}>
                      {page.label}
                    </Txt>
                    <Check
                      on={on}
                      onPress={() => toggle(role.key, page.key)}
                      label={`${role.label}: ${page.label}`}
                    />
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </View>
    </View>
  );
}
