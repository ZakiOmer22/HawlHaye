import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Share, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../../api/endpoints";
import type { Session } from "../../api/types";
import { SupportApi, type Passkey } from "../../api/support";
import { createPasskey, passkeysSupported } from "../../lib/passkeys";
import {
  Banner,
  Button,
  Card,
  Field,
  Loading,
  Modal,
  Pill,
  Screen,
  Spinner,
  Txt,
} from "../../components/ui";
import { useAuth } from "../../auth/AuthContext";
import { usePrefs } from "../../prefs";
import { PasswordModal, errMsg } from "./common";

function relativeTime(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
function describeUA(ua: string | null): string {
  if (!ua) return "Unknown device";
  if (/mobile|android|iphone|ipad/i.test(ua)) return "Mobile device";
  if (/edg/i.test(ua)) return "Edge browser";
  if (/chrome/i.test(ua)) return "Chrome browser";
  if (/firefox/i.test(ua)) return "Firefox browser";
  if (/safari/i.test(ua)) return "Safari browser";
  return "Browser";
}
function codesText(codes: string[]): string {
  return [
    "HAWLHAYE — Backup Recovery Codes",
    `Generated: ${new Date().toLocaleString()}`,
    "",
    "Each code can only be used ONCE. Store them somewhere safe.",
    "",
    ...codes,
  ].join("\n");
}

function CardHead({
  icon,
  iconColor,
  title,
  badge,
  desc,
  right,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  badge?: React.ReactNode;
  desc: string;
  right?: React.ReactNode;
}) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ flexDirection: "row", gap: 16, alignItems: "flex-start" }}>
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: c.app,
          borderColor: c.border,
          borderWidth: 1,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Txt size={18} weight="700">
            {title}
          </Txt>
          {badge}
        </View>
        <Txt size={14} color={c.secondary} style={{ marginTop: 4 }}>
          {desc}
        </Txt>
      </View>
      {right}
    </View>
  );
}

function CodesGrid({ codes }: { codes: string[] }) {
  const { palette: c } = usePrefs();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {codes.map((code) => (
        <View
          key={code}
          style={{
            width: "48%",
            flexGrow: 1,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.panel,
            paddingVertical: 8,
          }}
        >
          <Txt size={14} weight="700" color={c.accent} align="center" tracking={0.05} selectable>
            {code}
          </Txt>
        </View>
      ))}
    </View>
  );
}

export function ProfileSecurityScreen() {
  const { t, palette: c } = usePrefs();
  const { refresh } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [setup, setSetup] = useState<{ secret: string; qrCodeUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [fresh, setFresh] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState<
    null | { kind: "setup" } | { kind: "passkey"; id: string } | { kind: "addPasskey" }
  >(null);
  const [disableOpen, setDisableOpen] = useState(false);
  const [dPw, setDPw] = useState("");
  const [dTok, setDTok] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [regenOpen, setRegenOpen] = useState(false);
  const [rPw, setRPw] = useState("");
  const [rTok, setRTok] = useState("");
  const [regenCodes, setRegenCodes] = useState<string[] | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [sessError, setSessError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const loadCount = useCallback(async () => {
    try {
      setRemaining((await SupportApi.backupRemaining()).remaining);
    } catch {
      setRemaining(null);
    }
  }, []);
  const loadSessions = useCallback(async () => {
    try {
      setSessions(await Api.sessions());
      setSessError(null);
    } catch (e) {
      setSessError(errMsg(e, "Failed to load sessions"));
    }
  }, []);
  const load = useCallback(
    async (pull: boolean) => {
      if (pull) setRefreshing(true);
      try {
        const [me, pk] = await Promise.all([Api.me(), SupportApi.passkeys()]);
        setEnabled(me.twoFactorEnabled);
        setPasskeys(pk);
        setError(null);
        if (me.twoFactorEnabled) void loadCount();
        void loadSessions();
      } catch {
        setError("Failed to load security status");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadCount, loadSessions],
  );
  useEffect(() => {
    void load(false);
  }, [load]);

  async function onPassword(password: string) {
    if (!pw) return;
    setBusy(true);
    setError(null);
    try {
      if (pw.kind === "setup") {
        setSetup(await SupportApi.setup2FA(password));
      } else if (pw.kind === "addPasskey") {
        const options = await SupportApi.passkeyRegisterOptions(password);
        const cred = await createPasskey(options);
        if (cred) {
          await SupportApi.passkeyRegisterVerify(cred);
          setPasskeys(await SupportApi.passkeys());
          setOk("Passkey added. You can now sign in with it.");
        }
      } else {
        await SupportApi.deletePasskey(pw.id, password);
        setPasskeys((p) => p.filter((x) => x.id !== (pw as { id: string }).id));
        setOk("Passkey removed.");
      }
    } catch (e) {
      setError(
        errMsg(
          e,
          pw.kind === "setup"
            ? "Failed to setup 2FA"
            : pw.kind === "addPasskey"
              ? "Could not add the passkey (cancelled or not supported on this device)."
              : "Failed to remove passkey",
        ),
      );
    } finally {
      setPw(null);
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const r = await SupportApi.verify2FA(code);
      setEnabled(true);
      setSetup(null);
      setCode("");
      setFresh(r.backupCodes ?? null);
      setOk("Two-Factor Authentication has been enabled.");
      void loadCount();
      void refresh().catch(() => undefined);
    } catch (e) {
      setError(errMsg(e, "Invalid code"));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!dPw || dTok.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await SupportApi.disable2FA(dPw, dTok);
      setEnabled(false);
      setDisableOpen(false);
      setDPw("");
      setDTok("");
      setFresh(null);
      setRemaining(null);
      setOk("Two-Factor Authentication has been disabled.");
      void refresh().catch(() => undefined);
    } catch (e) {
      setError(errMsg(e, "Failed to disable 2FA"));
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    const tok = rTok.trim();
    if (!rPw || !tok) return;
    setBusy(true);
    setRegenError(null);
    try {
      const r = await SupportApi.regenerateBackup(rPw, tok);
      setRegenCodes(r.backupCodes);
      setRegenOpen(false);
      setRPw("");
      setRTok("");
      void loadCount();
    } catch (e) {
      setRegenError(errMsg(e, "Failed to regenerate codes"));
    } finally {
      setBusy(false);
    }
  }

  function revoke(s: Session) {
    Alert.alert(
      "Active Sessions",
      "Sign out this session? The device will be logged out immediately.",
      [
        { text: t("support.form.cancel"), style: "cancel" },
        {
          text: t("security.revoke"),
          style: "destructive",
          onPress: () => {
            setRevoking(s.id);
            Api.revokeSession(s.id)
              .then(loadSessions)
              .catch((e: unknown) => setSessError(errMsg(e, "Failed to revoke session")))
              .finally(() => setRevoking(null));
          },
        },
      ],
    );
  }

  const shareCodes = (codes: string[]) => void Share.share({ message: codesText(codes) });
  const stateBadge = (on: boolean) => (
    <Pill label={on ? "Enabled" : "Disabled"} color={on ? c.emerald : c.muted} />
  );

  if (loading) return <Loading />;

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
          <Txt size={28} weight="900">
            Security Settings
          </Txt>
          <Txt size={14} color={c.secondary} style={{ marginTop: 8 }}>
            Manage your account security and authentication methods.
          </Txt>
        </View>
        {error && !disableOpen ? <Banner tone="danger">{error}</Banner> : null}
        {ok ? (
          <Pressable onPress={() => setOk(null)}>
            <Banner tone="ok">{ok} (tap to dismiss)</Banner>
          </Pressable>
        ) : null}

        <Card style={{ padding: 20 }}>
          <CardHead
            icon="shield-checkmark-outline"
            iconColor={c.accent}
            title="Two-Factor Authentication"
            badge={stateBadge(enabled)}
            desc="Add an extra layer of security to your account by requiring a code from your authenticator app when logging in."
          />
          <View style={{ marginTop: 16 }}>
            {!enabled && !setup ? (
              <Button title="Enable 2FA" disabled={busy} onPress={() => setPw({ kind: "setup" })} />
            ) : null}
            {enabled ? (
              <Button variant="danger" title="Disable" onPress={() => setDisableOpen(true)} />
            ) : null}
          </View>
          {setup ? (
            <View
              style={{
                marginTop: 24,
                borderTopWidth: 1,
                borderTopColor: c.border,
                paddingTop: 24,
                gap: 16,
              }}
            >
              <Txt size={14} weight="700">
                1. Scan this QR code
              </Txt>
              <View
                style={{
                  alignSelf: "center",
                  backgroundColor: "#FFFFFF",
                  padding: 8,
                  borderRadius: 12,
                }}
              >
                <Image
                  source={{ uri: setup.qrCodeUrl }}
                  style={{ width: 160, height: 160 }}
                  contentFit="contain"
                  accessibilityLabel="2FA QR Code"
                />
              </View>
              <Txt size={14} weight="700">
                2. Enter the 6-digit code
              </Txt>
              <TextInput
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, ""))}
                maxLength={6}
                keyboardType="number-pad"
                placeholder="000000"
                placeholderTextColor={c.faint}
                style={{
                  alignSelf: "flex-start",
                  width: 200,
                  backgroundColor: c.app,
                  borderColor: c.border,
                  borderWidth: 1,
                  borderRadius: 12,
                  paddingVertical: 12,
                  textAlign: "center",
                  fontSize: 20,
                  letterSpacing: 8,
                  color: c.primary,
                }}
              />
              <Txt size={12} muted>
                Or manually enter the code:{" "}
                <Txt size={12} color={c.accent} selectable>
                  {setup.secret}
                </Txt>
              </Txt>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  small
                  title={busy ? "Verifying..." : "Verify & Activate"}
                  busy={busy}
                  disabled={code.length !== 6}
                  onPress={() => void verify()}
                  style={{ flex: 1 }}
                />
                <Button small variant="ghost" title="Cancel" onPress={() => setSetup(null)} />
              </View>
            </View>
          ) : null}
        </Card>

        <Card style={{ padding: 20 }}>
          <CardHead
            icon="finger-print-outline"
            iconColor={c.accent}
            title="Passkeys"
            badge={stateBadge(passkeys.length > 0)}
            desc="Sign in with your fingerprint, face, or screen lock instead of a password."
          />
          {passkeysSupported() ? (
            <View style={{ marginTop: 12 }}>
              <Button
                small
                icon="add-outline"
                title="Add a passkey on this phone"
                disabled={busy}
                onPress={() => setPw({ kind: "addPasskey" })}
              />
            </View>
          ) : (
            <Txt size={12} muted style={{ marginTop: 12 }}>
              Passkeys need the installed app (not Expo Go). You can also add one from the HAWLHAYE
              web app.
            </Txt>
          )}
          {passkeys.length > 0 ? (
            <View
              style={{
                marginTop: 16,
                borderTopWidth: 1,
                borderTopColor: c.border,
                paddingTop: 16,
                gap: 12,
              }}
            >
              <Txt size={12} weight="700" upper tracking={0.05} muted>
                Registered Passkeys
              </Txt>
              {passkeys.map((pk) => (
                <View
                  key={pk.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.app,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                  }}
                >
                  <Ionicons name="finger-print-outline" size={16} color={c.emerald} />
                  <View style={{ flex: 1 }}>
                    <Txt size={14} weight="500">
                      Device Passkey
                    </Txt>
                    <Txt size={12} muted>
                      {new Date(pk.createdAt).toLocaleDateString()}
                    </Txt>
                  </View>
                  <Pressable
                    onPress={() => setPw({ kind: "passkey", id: pk.id })}
                    disabled={busy}
                    accessibilityLabel="Remove passkey"
                    hitSlop={10}
                    style={{ padding: 8 }}
                  >
                    <Ionicons name="trash-outline" size={16} color={c.red} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        {enabled ? (
          <Card style={{ padding: 20 }}>
            <CardHead
              icon="key-outline"
              iconColor={c.accent}
              title={t("security.backupCodes.title")}
              desc="Single-use recovery codes. Use one if you lose access to your authenticator app."
            />
            {remaining !== null ? (
              <Txt
                size={12}
                weight="700"
                color={remaining === 0 ? c.red : c.emerald}
                style={{ marginTop: 8 }}
              >
                {remaining} of 10 codes remaining
              </Txt>
            ) : null}
            <Button
              variant="secondary"
              small
              icon="refresh"
              title={remaining === 0 ? "Generate" : "Regenerate"}
              disabled={busy || remaining === null}
              onPress={() => setRegenOpen(true)}
              style={{ marginTop: 16 }}
            />
            {regenError && !regenOpen ? <Banner tone="danger">{regenError}</Banner> : null}
            {regenCodes ? (
              <View
                style={{
                  marginTop: 16,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                  padding: 16,
                  gap: 12,
                }}
              >
                <Txt size={14} weight="700">
                  {t("security.backupCodes.saveNow")}
                </Txt>
                <CodesGrid codes={regenCodes} />
                <Button
                  variant="secondary"
                  small
                  icon="share-outline"
                  title="Copy / Save"
                  onPress={() => shareCodes(regenCodes)}
                />
                <Button
                  small
                  title={t("security.backupCodes.saved")}
                  onPress={() => setRegenCodes(null)}
                />
              </View>
            ) : null}
          </Card>
        ) : null}

        <Card style={{ padding: 20 }}>
          <CardHead
            icon="phone-portrait-outline"
            iconColor={c.blue}
            title={t("security.sessions.title")}
            desc="Every device currently signed in to your account. Revoke anything you don't recognize."
            right={
              <Pressable
                onPress={() => void loadSessions()}
                accessibilityLabel="Refresh sessions"
                hitSlop={8}
                style={{ padding: 8 }}
              >
                <Ionicons name="refresh" size={14} color={c.muted} />
              </Pressable>
            }
          />
          <View style={{ marginTop: 16, gap: 8 }}>
            {sessError ? <Banner tone="danger">{sessError}</Banner> : null}
            {sessions === null ? (
              <View style={{ paddingVertical: 24 }}>
                <Spinner />
              </View>
            ) : sessions.length === 0 ? (
              <Txt size={14} color={c.secondary} align="center" style={{ paddingVertical: 24 }}>
                No active sessions.
              </Txt>
            ) : (
              sessions.map((s) => (
                <View
                  key={s.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.app,
                    padding: 12,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Txt size={14} weight="700" numberOfLines={1}>
                      {describeUA(s.userAgent)}
                    </Txt>
                    <Txt size={12} color={c.secondary} numberOfLines={1} style={{ marginTop: 2 }}>
                      {s.ip ?? "Unknown IP"} · Last active {relativeTime(s.lastSeenAt)}
                    </Txt>
                  </View>
                  <Pressable
                    onPress={() => revoke(s)}
                    disabled={revoking === s.id}
                    accessibilityLabel="Sign out this session"
                    style={{ padding: 10, opacity: revoking === s.id ? 0.5 : 1 }}
                  >
                    {revoking === s.id ? (
                      <Spinner size="small" />
                    ) : (
                      <Ionicons name="trash-outline" size={16} color={c.red} />
                    )}
                  </Pressable>
                </View>
              ))
            )}
          </View>
        </Card>
      </ScrollView>

      <PasswordModal
        visible={pw !== null}
        title={
          pw?.kind === "passkey"
            ? "Remove Passkey"
            : pw?.kind === "addPasskey"
              ? "Add Passkey"
              : "Enable Two-Factor Authentication"
        }
        description={
          pw?.kind === "addPasskey"
            ? "Confirm your password, then approve with your fingerprint, face or screen lock."
            : pw?.kind === "passkey"
              ? "Please confirm your password to permanently remove this passkey."
              : "Please confirm your password to secure your 2FA setup."
        }
        busy={busy}
        onClose={() => setPw(null)}
        onConfirm={(p) => void onPassword(p)}
      />

      <Modal
        visible={disableOpen}
        onClose={() => {
          setDisableOpen(false);
          setDTok("");
        }}
        title="Disable 2FA"
        description="You are about to remove the extra security layer from your account. Please confirm your password and a current code from your authenticator app."
      >
        <Field
          secure
          placeholder="Password"
          value={dPw}
          onChangeText={setDPw}
          autoCapitalize="none"
        />
        <Field
          placeholder="6-digit authenticator code"
          value={dTok}
          onChangeText={(v) => setDTok(v.replace(/\D/g, ""))}
          keyboardType="number-pad"
          maxLength={6}
          autoComplete="one-time-code"
        />
        {error ? (
          <Txt size={12} color={c.red} align="center" style={{ marginBottom: 12 }}>
            {error}
          </Txt>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            variant="secondary"
            small
            title="Cancel"
            onPress={() => {
              setDisableOpen(false);
              setDTok("");
            }}
            style={{ flex: 1 }}
          />
          <Button
            variant="dangerSolid"
            small
            title="Disable 2FA"
            busy={busy}
            disabled={!dPw || dTok.length !== 6}
            onPress={() => void disable()}
            style={{ flex: 1 }}
          />
        </View>
      </Modal>

      <Modal
        visible={regenOpen}
        onClose={() => {
          setRegenOpen(false);
          setRPw("");
          setRTok("");
          setRegenError(null);
        }}
        title={t("security.backupCodes.regenerate")}
        description="This will invalidate your current codes and generate 10 new ones."
      >
        <Field
          secure
          placeholder="Confirm your password"
          value={rPw}
          onChangeText={setRPw}
          autoCapitalize="none"
        />
        <Field
          placeholder="Authenticator code (or a backup code)"
          value={rTok}
          onChangeText={setRTok}
          autoCapitalize="none"
          autoComplete="one-time-code"
        />
        {regenError ? (
          <Txt size={12} weight="700" color={c.red} style={{ marginBottom: 12 }}>
            {regenError}
          </Txt>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            variant="secondary"
            small
            title="Cancel"
            onPress={() => {
              setRegenOpen(false);
              setRPw("");
              setRTok("");
              setRegenError(null);
            }}
            style={{ flex: 1 }}
          />
          <Button
            small
            icon="refresh"
            title="Generate"
            busy={busy}
            disabled={!rPw || !rTok.trim()}
            onPress={() => void regenerate()}
            style={{ flex: 1 }}
          />
        </View>
      </Modal>

      <Modal
        visible={fresh !== null}
        onClose={() => setFresh(null)}
        title="Save your backup codes"
        description="These codes will only be shown once. Each can be used one time to sign in if you lose access to your authenticator."
      >
        {fresh ? (
          <View style={{ gap: 12 }}>
            <View
              style={{
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.app,
                padding: 16,
                gap: 12,
              }}
            >
              <Txt size={12} weight="700" upper tracking={0.05} muted>
                Recovery codes
              </Txt>
              <CodesGrid codes={fresh} />
            </View>
            <Button
              variant="secondary"
              small
              icon="share-outline"
              title="Copy / Save"
              onPress={() => shareCodes(fresh)}
            />
            <Button title="I've saved these codes" onPress={() => setFresh(null)} />
          </View>
        ) : null}
      </Modal>
    </Screen>
  );
}
