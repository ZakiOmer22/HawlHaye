import { useCallback, useEffect, useState } from "react";
import { Platform, RefreshControl, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRoute, type RouteProp } from "@react-navigation/native";
import * as DocumentPicker from "expo-document-picker";
import { usePrefs } from "../../prefs";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import type { MainStackParams } from "../../navigation/types";
import { Banner, Button, Chip, Empty, ErrorState, Loading, Screen, Txt } from "../../components/ui";
import {
  SettingsApi,
  normalizeAppConfig,
  type AppConfig,
  type SystemSettings,
} from "../../api/settings";
import { GeneralTab } from "./GeneralTab";
import { OrganizationTab } from "./OrganizationTab";
import { SecurityTab } from "./SecurityTab";
import { PermissionsTab } from "./PermissionsTab";
import { SystemTab } from "./SystemTab";
import { ExportsTab } from "./ExportsTab";
import { SecurityCheckTab } from "./SecurityCheckTab";
import { BackupsTab } from "./BackupsTab";
import { PlanTab, ProviderTab, RoleNamesTab } from "./SaasTabs";
import { AccessTab } from "./AccessTab";
import { OpsTab } from "./OpsTab";

type Tab =
  | "general"
  | "organization"
  | "security"
  | "permissions"
  | "system"
  | "exports"
  | "security_check"
  | "backups"
  | "plans"
  | "roles"
  | "access"
  | "ops"
  | "provider";
const TAB_IDS: readonly Tab[] = [
  "general",
  "organization",
  "security",
  "permissions",
  "system",
  "exports",
  "security_check",
  "backups",
  "plans",
  "roles",
  "access",
  "ops",
  "provider",
];

export function SettingsScreen() {
  const { palette: c, t } = usePrefs();
  const { user } = useAuth();
  const route = useRoute<RouteProp<MainStackParams, "Settings">>();
  const initial = route.params?.tab;
  const [activeTab, setActiveTab] = useState<Tab>(
    initial && (TAB_IDS as readonly string[]).includes(initial) ? (initial as Tab) : "general",
  );
  const [data, setData] = useState<SystemSettings | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfig>(() => normalizeAppConfig(null));
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const isAdmin = user?.role === "ADMINISTRATOR";

  useEffect(() => {
    if (initial && (TAB_IDS as readonly string[]).includes(initial)) setActiveTab(initial as Tab);
  }, [initial]);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await SettingsApi.get();
      setData(res);
      setAppConfig(normalizeAppConfig(res.appConfig));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void fetchSettings();
    else setLoading(false);
  }, [fetchSettings, isAdmin]);

  useEffect(() => {
    if (!success) return;
    const id = setTimeout(() => setSuccess(false), 3000);
    return () => clearTimeout(id);
  }, [success]);

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await SettingsApi.save({
        universityName: data.universityName,
        supportEmail: data.supportEmail,
        timezone: data.timezone,
        logoUrl: data.logoUrl,
        primaryColor: data.primaryColor,
        maintenanceMode: data.maintenanceMode,
        allowRegistration: data.allowRegistration,
        emailNotifications: data.emailNotifications,
        storageLimitMb: data.storageLimitMb,
        enforce2FA: data.enforce2FA,
        maxLoginAttempts: data.maxLoginAttempts,
        pagePermissions: data.pagePermissions,
        appConfig,
      });
      setSuccess(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const pickLogo = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: ["image/png", "image/jpeg", "image/svg+xml", "image/webp"],
        copyToCacheDirectory: true,
      });
      if (r.canceled || !r.assets[0]) return;
      const a = r.assets[0];
      setUploading(true);
      setError(null);
      const form = new FormData();
      if (Platform.OS === "web" && a.file) form.append("logo", a.file);
      else
        form.append("logo", {
          uri: a.uri,
          name: a.name,
          type: a.mimeType ?? "image/png",
        } as unknown as Blob);
      const res = await SettingsApi.uploadLogo(form);
      setData((prev) => (prev ? { ...prev, logoUrl: res.logoUrl } : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload logo.");
    } finally {
      setUploading(false);
    }
  };

  const tabs: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: "general", label: t("hub.tab.general"), icon: "business-outline" },
    { id: "organization", label: t("hub.tab.org"), icon: "location-outline" },
    { id: "security", label: t("hub.tab.access"), icon: "shield-outline" },
    { id: "permissions", label: t("hub.tab.perms"), icon: "shield-checkmark-outline" },
    { id: "system", label: t("hub.tab.system"), icon: "server-outline" },
    { id: "exports", label: t("hub.tab.exports"), icon: "grid-outline" },
    { id: "security_check", label: t("hub.tab.check"), icon: "alert-circle-outline" },
    { id: "backups", label: t("hub.tab.backups"), icon: "cloud-upload-outline" },
    { id: "plans", label: t("hub.tab.plans"), icon: "card-outline" },
    { id: "roles", label: "Role names", icon: "ribbon-outline" },
    { id: "access", label: "Roles & Features", icon: "options-outline" },
    ...(user?.isProvider
      ? [
          { id: "provider" as Tab, label: "Customers", icon: "people-outline" as const },
          { id: "ops" as Tab, label: "Operations", icon: "pulse-outline" as const },
        ]
      : []),
  ];
  const isFormTab =
    activeTab !== "security_check" &&
    activeTab !== "backups" &&
    activeTab !== "plans" &&
    activeTab !== "roles" &&
    activeTab !== "access" &&
    activeTab !== "ops" &&
    activeTab !== "provider";

  const header = (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name="settings-outline" size={14} color={c.accent} />
        <Txt size={11} weight="800" tracking={0.22} upper color={c.accent}>
          System Configuration
        </Txt>
      </View>
      <Txt size={24} weight="900" style={{ marginTop: 4 }}>
        {t("settings.title")}
      </Txt>
      <Txt size={14} color={c.secondary} style={{ marginTop: 6 }}>
        {t("settings.subtitle")}
      </Txt>
    </View>
  );

  if (!isAdmin)
    return (
      <Screen scroll>
        {header}
        <Empty icon="lock-closed-outline" title={t("error.forbidden")} />
      </Screen>
    );
  if (loading)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (!data)
    return (
      <Screen scroll>
        <ErrorState
          message={error ?? "Failed to load settings."}
          onRetry={() => {
            setLoading(true);
            void fetchSettings();
          }}
        />
      </Screen>
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.app }}>
      <Screen edges={["left", "right"]} pad={false}>
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={c.accent}
              onRefresh={() => {
                setRefreshing(true);
                void fetchSettings();
              }}
            />
          }
        >
          {header}
          {error ? <Banner tone="danger">{error}</Banner> : null}
          {success ? <Banner tone="ok">{t("settings.saved")}</Banner> : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityLabel={t("hub.nav")}
            contentContainerStyle={{ gap: 8, paddingBottom: 16 }}
          >
            {tabs.map((it) => (
              <Chip
                key={it.id}
                label={it.label}
                active={activeTab === it.id}
                onPress={() => setActiveTab(it.id)}
              />
            ))}
          </ScrollView>

          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.panel,
              padding: 16,
            }}
          >
            {activeTab === "general" ? (
              <GeneralTab
                data={data}
                setData={setData}
                uploading={uploading}
                onPickLogo={() => void pickLogo()}
              />
            ) : null}
            {activeTab === "organization" ? (
              <OrganizationTab value={appConfig} onChange={setAppConfig} />
            ) : null}
            {activeTab === "security" ? <SecurityTab data={data} setData={setData} /> : null}
            {activeTab === "permissions" ? <PermissionsTab data={data} setData={setData} /> : null}
            {activeTab === "system" ? <SystemTab data={data} setData={setData} /> : null}
            {activeTab === "exports" ? (
              <ExportsTab
                config={appConfig}
                onChange={setAppConfig}
                organization={data.universityName}
              />
            ) : null}
            {activeTab === "plans" ? <PlanTab /> : null}
            {activeTab === "security_check" ? <SecurityCheckTab /> : null}
            {activeTab === "backups" ? <BackupsTab /> : null}
            {activeTab === "roles" ? <RoleNamesTab /> : null}
            {activeTab === "access" ? <AccessTab /> : null}
            {activeTab === "ops" && user?.isProvider ? <OpsTab /> : null}
            {activeTab === "provider" && user?.isProvider ? <ProviderTab /> : null}
          </View>

          {isFormTab ? (
            <View style={{ marginTop: 16 }}>
              <Button
                icon="save-outline"
                title={saving ? t("settings.saving") : t("settings.save_changes")}
                busy={saving}
                disabled={uploading}
                onPress={() => void handleSave()}
              />
            </View>
          ) : null}
        </ScrollView>
      </Screen>
    </View>
  );
}
