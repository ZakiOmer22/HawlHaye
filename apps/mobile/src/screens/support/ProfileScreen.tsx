import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../../api/endpoints";
import type { Me, Office, Session } from "../../api/types";
import { roleLabel as roleLabelFor } from "../../i18n";
import { Card, ErrorState, Banner, Screen, Skeleton, Spinner, Txt } from "../../components/ui";
import { LANGUAGES } from "../../i18n/types";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { errMsg, useNav } from "./common";

const prettyDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const prettyDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function browserOf(ua: string | null): string {
  if (!ua) return "Unknown device";
  if (/Edg\//i.test(ua)) return "Microsoft Edge";
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return "Opera";
  if (/Chrome\//i.test(ua)) return "Chrome";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Safari\//i.test(ua)) return "Safari";
  return "Unknown browser";
}

function SectionCard({
  icon,
  title,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  children: React.ReactNode;
}) {
  const { palette: c } = usePrefs();
  return (
    <Card style={{ padding: 20 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <Ionicons name={icon} size={16} color={c.accent} />
        <Txt size={14} weight="800" upper tracking={0.05}>
          {title}
        </Txt>
      </View>
      {children}
    </Card>
  );
}

function Choice({
  on,
  onPress,
  label,
  icon,
}: {
  on: boolean;
  onPress: () => void;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { palette: c } = usePrefs();
  return (
    <Pressable
      onPress={onPress}
      accessibilityState={{ selected: on }}
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minHeight: 44,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: on ? alpha(c.accent, 0.4) : c.border,
        backgroundColor: on ? alpha(c.accent, 0.15) : c.app,
      }}
    >
      {icon ? <Ionicons name={icon} size={16} color={on ? c.accent : c.muted} /> : null}
      <Txt size={14} weight="700" color={on ? c.accent : c.muted}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function ProfileScreen() {
  const { t, palette: c, language, theme, setLanguage, setTheme, edition } = usePrefs();
  const nav = useNav();
  const [user, setUser] = useState<Me | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (pull: boolean) => {
    if (pull) setRefreshing(true);
    try {
      const [u, o, s] = await Promise.all([
        Api.me(),
        Api.offices().catch(() => [] as Office[]),
        Api.sessions().catch(() => [] as Session[]),
      ]);
      setUser(u);
      setOffices(o);
      setSessions(s);
      setError(null);
    } catch (e) {
      setError(errMsg(e, "Could not load profile"));
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    void load(false);
  }, [load]);

  function revoke(s: Session) {
    Alert.alert(
      t("security.revoke"),
      "Sign out of this session? If this is your current device you will be logged out.",
      [
        { text: t("support.form.cancel"), style: "cancel" },
        {
          text: t("security.revoke"),
          style: "destructive",
          onPress: () => {
            setRevoking(s.id);
            Api.revokeSession(s.id)
              .then(() => {
                setSessions((p) => p?.filter((x) => x.id !== s.id) ?? null);
                setNotice("Session signed out.");
              })
              .catch((e: unknown) => setError(errMsg(e, "Could not sign out that session")))
              .finally(() => setRevoking(null));
          },
        },
      ],
    );
  }

  if (error && !user)
    return (
      <Screen>
        <ErrorState
          title="Could not load profile"
          message={error}
          onRetry={() => void load(false)}
        />
      </Screen>
    );
  if (!user || !sessions)
    return (
      <Screen>
        <Skeleton style={{ height: 40, width: 240, marginBottom: 16 }} />
        <Skeleton style={{ height: 190, borderRadius: 16, marginBottom: 16 }} />
        <Skeleton style={{ height: 190, borderRadius: 16 }} />
      </Screen>
    );

  const office = user.officeId ? offices.find((o) => o.id === user.officeId) : null;
  const roleLabel = roleLabelFor(user.role, edition);
  const Dt = ({
    icon,
    label,
    value,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string;
  }) => (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <Ionicons name={icon} size={12} color={c.muted} />
        <Txt size={10} weight="800" upper tracking={0.1} muted>
          {label}
        </Txt>
      </View>
      <Txt size={14} weight="700" selectable>
        {value}
      </Txt>
    </View>
  );

  return (
    <Screen pad={false}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={c.accent}
          />
        }
      >
        <View>
          <Txt size={12} weight="800" upper tracking={0.22} color={c.accent}>
            Account
          </Txt>
          <Txt size={28} weight="900" style={{ marginTop: 4 }}>
            {t("profile.title")}
          </Txt>
          <Txt size={14} color={c.secondary} style={{ marginTop: 8 }}>
            {t("profile.subtitle")}
          </Txt>
        </View>
        {notice ? <Banner tone="ok">{notice}</Banner> : null}

        <SectionCard icon="person-circle-outline" title={t("profile.details")}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 24 }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 16,
                backgroundColor: c.app,
                borderColor: c.border,
                borderWidth: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Txt size={24} weight="900" color={c.accent}>
                {user.fullName.charAt(0).toUpperCase()}
              </Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt size={20} weight="700" numberOfLines={1}>
                {user.fullName}
              </Txt>
              <Txt
                size={14}
                weight="700"
                upper
                tracking={0.05}
                color={c.accent}
                style={{ marginTop: 2 }}
              >
                {roleLabel}
              </Txt>
            </View>
          </View>
          <Dt icon="mail-outline" label={t("profile.email")} value={user.email} />
          <Dt icon="shield-outline" label={t("profile.role")} value={roleLabel} />
          <Dt icon="business-outline" label={t("profile.office")} value={office?.name ?? "—"} />
          <Dt
            icon="calendar-outline"
            label={t("profile.memberSince")}
            value={prettyDate(user.createdAt)}
          />
          <Txt size={12} muted>
            To change your name, role, or office, contact your Administrator.
          </Txt>
        </SectionCard>

        <SectionCard icon="shield-outline" title={t("security.title")}>
          <View
            style={{
              backgroundColor: c.app,
              borderColor: c.border,
              borderWidth: 1,
              borderRadius: 12,
              padding: 16,
              marginBottom: 16,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="key-outline" size={14} color={c.primary} />
              <Txt size={14} weight="700">
                {t("security.changePassword")}
              </Txt>
            </View>
            <Txt size={12} muted>
              {t("security.changePasswordHint")}
            </Txt>
            <Pressable
              onPress={() => nav.navigate("ChangePassword")}
              style={{
                alignSelf: "flex-start",
                backgroundColor: c.accent,
                borderRadius: 8,
                paddingHorizontal: 12,
                paddingVertical: 10,
              }}
            >
              <Txt size={12} weight="700" color={c.accentText}>
                {t("security.changePassword")}
              </Txt>
            </Pressable>
          </View>
          <Pressable
            onPress={() => nav.navigate("ProfileSecurity")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 44,
              marginBottom: 16,
            }}
          >
            <Ionicons name="shield-checkmark-outline" size={16} color={c.accent} />
            <Txt size={14} weight="700" color={c.accent} style={{ flex: 1 }}>
              {t("security.2fa.title")}
            </Txt>
            <Ionicons name="chevron-forward" size={16} color={c.muted} />
          </Pressable>

          <View
            style={{
              backgroundColor: c.app,
              borderColor: c.border,
              borderWidth: 1,
              borderRadius: 12,
              padding: 16,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="laptop-outline" size={14} color={c.primary} />
                <Txt size={14} weight="700">
                  {t("security.sessions")}
                </Txt>
              </View>
              <View
                style={{
                  backgroundColor: c.panel,
                  borderColor: c.border,
                  borderWidth: 1,
                  borderRadius: 4,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                }}
              >
                <Txt size={10} weight="700" muted>
                  {sessions.length}
                </Txt>
              </View>
            </View>
            {sessions.length === 0 ? (
              <Txt size={12} muted style={{ paddingVertical: 12 }}>
                {t("security.noSessions")}
              </Txt>
            ) : (
              <View style={{ gap: 8 }}>
                {sessions.map((s) => (
                  <View
                    key={s.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 12,
                      borderRadius: 8,
                      borderColor: c.border,
                      borderWidth: 1,
                      backgroundColor: alpha(c.panel, 0.6),
                      padding: 12,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Txt size={14} weight="700" numberOfLines={1}>
                        {browserOf(s.userAgent)}
                      </Txt>
                      <Txt size={11} muted style={{ marginTop: 2 }}>
                        {s.ip ?? "Unknown IP"} · {prettyDateTime(s.lastSeenAt)}
                      </Txt>
                    </View>
                    <Pressable
                      onPress={() => revoke(s)}
                      disabled={revoking === s.id}
                      accessibilityLabel="Sign out this session"
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        minHeight: 36,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: alpha("#EF4444", 0.2),
                        backgroundColor: alpha("#EF4444", 0.1),
                        paddingHorizontal: 10,
                        opacity: revoking === s.id ? 0.5 : 1,
                      }}
                    >
                      {revoking === s.id ? (
                        <Spinner size="small" />
                      ) : (
                        <Ionicons name="log-out-outline" size={12} color={c.red} />
                      )}
                      <Txt size={11} weight="700" color={c.red}>
                        {t("security.revoke")}
                      </Txt>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            <Txt size={11} muted style={{ marginTop: 12 }}>
              {t("security.sessionCurrentHint")}
            </Txt>
          </View>
        </SectionCard>

        <SectionCard icon="globe-outline" title={t("prefs.title")}>
          <Txt size={14} weight="700" style={{ marginBottom: 4 }}>
            {t("prefs.language")}
          </Txt>
          <Txt size={12} muted style={{ marginBottom: 12 }}>
            {t("prefs.languageHint")}
          </Txt>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 20 }}>
            {LANGUAGES.map((l) => (
              <Choice
                key={l.code}
                on={language === l.code}
                onPress={() => setLanguage(l.code)}
                label={l.native}
              />
            ))}
          </View>
          <Txt size={14} weight="700" style={{ marginBottom: 4 }}>
            {t("prefs.theme")}
          </Txt>
          <Txt size={12} muted style={{ marginBottom: 12 }}>
            {t("prefs.themeHint")}
          </Txt>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Choice
              on={theme === "dark"}
              onPress={() => setTheme("dark")}
              icon="moon-outline"
              label={t("menu.theme.dark")}
            />
            <Choice
              on={theme === "light"}
              onPress={() => setTheme("light")}
              icon="sunny-outline"
              label={t("menu.theme.light")}
            />
          </View>
        </SectionCard>
        {error ? <Banner tone="danger">{error}</Banner> : null}
      </ScrollView>
    </Screen>
  );
}
