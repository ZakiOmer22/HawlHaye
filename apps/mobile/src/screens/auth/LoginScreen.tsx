import React, { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Api } from "../../api/endpoints";
import { getItem, setItem, deleteItem } from "../../lib/storage";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, Button, Field, Txt } from "../../components/ui";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { passkeysSupported } from "../../lib/passkeys";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import type { AuthStackParams } from "../../navigation/types";
import { AuthLayout } from "./shared";

// Mirrors the web's dev-only demo accounts (never shipped in release builds).
const DEMO_WORKSPACES: string[] = ["uoh"];
const DEMO_PASSWORD = "12345678";
const DEMO_ACCOUNTS = [
  { label: "Admin", email: "admin@mail.com", tone: "muted" },
  { label: "Dean", email: "dean@mail.com", tone: "amber" },
  { label: "Deputy", email: "deputy@mail.com", tone: "amber" },
  { label: "Faculty", email: "faculty@mail.com", tone: "blue" },
  { label: "Labs", email: "labs@mail.com", tone: "violet" },
  { label: "Office", email: "office@mail.com", tone: "amber" },
  { label: "Tech", email: "tech@mail.com", tone: "emerald" },
] as const;

function loginError(err: unknown, isBackup: boolean): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "invalid_credentials":
        return "Incorrect email or password.";
      case "invalid_token":
        return isBackup
          ? "Invalid or already-used backup code."
          : "Invalid or expired authentication code.";
      case "account_locked":
        return "This account is temporarily locked. Try again later.";
      case "too_many_requests":
        return "Too many attempts. Wait a few minutes and try again.";
      case "org_suspended":
        return "Your organisation's workspace is suspended. Contact your provider.";
      case "csrf_failed":
        return "Session expired. Please try again.";
      case "forbidden":
        return err.message.toLowerCase().includes("deactivated")
          ? "Your account has been deactivated. Please contact your Administrator."
          : "You do not have permission to sign in.";
      case "network":
        return "Could not reach the server. Please check your connection.";
      default:
        return err.message || "Sign-in failed.";
    }
  }
  return "Could not reach the server. Please check your connection.";
}

export function LoginScreen() {
  const { palette: c, setEdition } = usePrefs();
  const { login, loginWithPasskey, complete2FA } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<AuthStackParams>>();

  const WS_KEY = "hawl.workspace";
  const [workspace, setWorkspace] = useState<{
    name: string;
    slug: string;
    logoUrl: string | null;
  } | null>(null);
  const [slugInput, setSlugInput] = useState("");
  const [wsBusy, setWsBusy] = useState(false);
  const [matches, setMatches] = useState<{ name: string; slug: string; logoUrl: string | null }[]>(
    [],
  );

  useEffect(() => {
    const q = slugInput.trim();
    const t = setTimeout(() => {
      Api.searchWorkspaces(q)
        .then((r) => setMatches(r.workspaces))
        .catch(() => setMatches([]));
    }, 250);
    return () => clearTimeout(t);
  }, [slugInput]);

  async function pickWorkspace(raw: string, silent = false) {
    const slug = raw.trim().toLowerCase();
    if (!slug) return;
    setWsBusy(true);
    setError(null);
    try {
      const r = await Api.workspace(slug);
      setWorkspace(r.workspace);
      setEdition(r.workspace.edition as "EDUCATION" | "BUSINESS");
      await setItem(WS_KEY, r.workspace.slug).catch(() => undefined);
    } catch {
      if (silent) await deleteItem(WS_KEY).catch(() => undefined);
      else setError("We couldn't find that workspace. Search by name or check your code.");
    } finally {
      setWsBusy(false);
    }
  }

  async function changeWorkspace() {
    setWorkspace(null);
    setEdition("EDUCATION");
    setEmail("");
    setPassword("");
    setError(null);
    await deleteItem(WS_KEY).catch(() => undefined);
  }

  useEffect(() => {
    getItem(WS_KEY)
      .then((s) => (s ? pickWorkspace(s, true) : undefined))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [requires2FA, setRequires2FA] = useState(false);
  const [tempToken, setTempToken] = useState("");
  const [code, setCode] = useState("");
  const [isBackup, setIsBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isCodeValid = isBackup ? code.replace(/[-\s]/g, "").length === 10 : code.length === 6;
  const disabled = submitting || (requires2FA ? !isCodeValid : !email || !password);

  function resetToLogin() {
    setRequires2FA(false);
    setCode("");
    setTempToken("");
    setIsBackup(false);
    setError(null);
  }

  async function onPasskey() {
    if (!email.trim()) {
      setError("Enter your email first, then tap the passkey button.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await loginWithPasskey(email);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? "No passkey found for this account. Sign in with your password."
          : "Passkey sign-in was cancelled or is not available on this device.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function onSubmit() {
    if (disabled) return;
    setError(null);
    setSubmitting(true);
    try {
      if (requires2FA) {
        await complete2FA(
          tempToken,
          isBackup ? code.replace(/[-\s]/g, "").toUpperCase() : code,
          isBackup,
        );
      } else {
        const r = await login(email, password, workspace?.slug);
        if (r.step === "2fa") {
          setRequires2FA(true);
          setTempToken(r.tempToken);
        }
      }
      // On success AuthContext flips status to signedIn and RootNavigator swaps the stack.
    } catch (err) {
      setError(loginError(err, isBackup));
    } finally {
      setSubmitting(false);
    }
  }

  const title = !workspace
    ? "Find your workspace."
    : requires2FA
      ? isBackup
        ? "Backup Code"
        : "Two-Factor Auth."
      : `Welcome to ${workspace.name}.`;
  const subtitle = !workspace
    ? "Enter the workspace code your organisation received when it subscribed."
    : requires2FA
      ? isBackup
        ? "Enter one of your 10-character backup recovery codes."
        : "Enter the 6-digit code from your authenticator app."
      : "Sign in to continue to your institutional workspace.";

  const toneColor = (tone: (typeof DEMO_ACCOUNTS)[number]["tone"]) =>
    tone === "muted" ? c.muted : c[tone];

  if (!workspace) {
    return (
      <AuthLayout title={title} subtitle={subtitle}>
        <Field
          label="Choose or search your organisation"
          value={slugInput}
          onChangeText={(v) => {
            setSlugInput(v);
            if (error) setError(null);
          }}
          placeholder="Name or code, e.g. uoh"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={60}
          returnKeyType="next"
          onSubmitEditing={() => pickWorkspace(slugInput)}
        />
        {matches.map((m) => (
          <Pressable
            key={m.slug}
            onPress={() => pickWorkspace(m.slug)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 12,
              marginBottom: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.panel,
            }}
          >
            {m.logoUrl ? (
              <Image
                source={{ uri: m.logoUrl }}
                style={{ width: 36, height: 36, borderRadius: 8 }}
                resizeMode="contain"
              />
            ) : (
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: alpha(c.accent, 0.12),
                }}
              >
                <Txt size={15} weight="800" color={c.accent}>
                  {m.name.slice(0, 1).toUpperCase()}
                </Txt>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Txt size={14} weight="800">
                {m.name}
              </Txt>
              <Txt size={11} muted>
                {m.slug}
              </Txt>
            </View>
          </Pressable>
        ))}
        {error ? (
          <View style={{ marginBottom: 16 }}>
            <Banner tone="danger">{error}</Banner>
          </View>
        ) : null}
        <Button
          title="Next"
          onPress={() => pickWorkspace(slugInput)}
          busy={wsBusy}
          disabled={wsBusy || !slugInput.trim()}
        />
        <Pressable
          onPress={() => nav.navigate("RequestAccess")}
          style={{ paddingVertical: 16, alignItems: "center" }}
        >
          <Txt size={13} muted>
            {"Not a customer yet? "}
            <Txt size={13} weight="800" color={c.accent}>
              Request access
            </Txt>
          </Txt>
        </Pressable>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={title} subtitle={subtitle}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 12,
          marginBottom: 20,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.panel,
        }}
      >
        {workspace.logoUrl ? (
          <Image
            source={{ uri: workspace.logoUrl }}
            style={{ width: 40, height: 40, borderRadius: 8 }}
            resizeMode="contain"
          />
        ) : (
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: alpha(c.accent, 0.12),
            }}
          >
            <Txt size={16} weight="800" color={c.accent}>
              {workspace.name.slice(0, 1).toUpperCase()}
            </Txt>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Txt size={14} weight="800">
            {workspace.name}
          </Txt>
          <Txt size={11} muted>
            {workspace.slug}
          </Txt>
        </View>
        <Pressable onPress={changeWorkspace} hitSlop={10}>
          <Txt size={12} weight="700" color={c.accent}>
            Change
          </Txt>
        </Pressable>
      </View>
      {requires2FA ? (
        <>
          <Field
            label={isBackup ? "Backup Recovery Code" : "Authentication Code"}
            value={code}
            onChangeText={(v) => {
              setCode(v);
              if (error) setError(null);
            }}
            maxLength={isBackup ? 11 : 6}
            placeholder={isBackup ? "XXXXX-XXXXX" : "000000"}
            keyboardType={isBackup ? "default" : "number-pad"}
            autoCapitalize={isBackup ? "characters" : "none"}
            autoCorrect={false}
            autoFocus
            mono
            centered
            style={{ fontSize: isBackup ? 18 : 24, letterSpacing: isBackup ? 3 : 10 }}
            onSubmitEditing={onSubmit}
          />
          <Pressable
            onPress={() => {
              setIsBackup(!isBackup);
              setCode("");
              setError(null);
            }}
            hitSlop={8}
            style={{ marginTop: -8, marginBottom: 16 }}
          >
            <Txt size={12} muted>
              {isBackup ? "Use authenticator code instead" : "Use a backup code instead"}
            </Txt>
          </Pressable>
        </>
      ) : (
        <>
          <Field
            label="Email address"
            icon="mail-outline"
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              if (error) setError(null);
            }}
            placeholder="you@cecit.edu.so"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
          />
          <Field
            label="Password"
            labelRight={
              <Pressable onPress={() => nav.navigate("ForgotPassword")} hitSlop={10}>
                <Txt size={12} weight="700" color={c.accent}>
                  Forgot password?
                </Txt>
              </Pressable>
            }
            icon="lock-closed-outline"
            secure
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (error) setError(null);
            }}
            placeholder="••••••••"
            maxLength={128}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={onSubmit}
          />
        </>
      )}

      {error ? (
        <View style={{ marginBottom: 16 }}>
          <Banner tone="danger">{error}</Banner>
        </View>
      ) : null}

      <Button
        title={
          requires2FA ? (isBackup ? "Verify Backup Code" : "Verify Code") : "Sign in to Workspace"
        }
        onPress={onSubmit}
        busy={submitting}
        disabled={disabled}
      />

      {!requires2FA && passkeysSupported() ? (
        <View style={{ marginTop: 10 }}>
          <Button
            variant="secondary"
            icon="finger-print-outline"
            title="Sign in with a passkey"
            onPress={() => void onPasskey()}
            disabled={submitting}
          />
        </View>
      ) : null}

      {requires2FA ? (
        <Pressable onPress={resetToLogin} style={{ paddingVertical: 16, alignItems: "center" }}>
          <Txt size={12} muted>
            Back to login
          </Txt>
        </Pressable>
      ) : null}

      {DEMO_WORKSPACES.includes(workspace.slug) && !requires2FA ? (
        <View
          style={{
            marginTop: 40,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.panel,
            padding: 20,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 16,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
              <View style={{ height: 8, width: 8, borderRadius: 4, backgroundColor: c.emerald }} />
              <Txt size={12} weight="800" tracking={0.15} upper muted>
                Demo Accounts
              </Txt>
            </View>
            <View
              style={{
                backgroundColor: c.accent,
                borderRadius: 6,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Txt size={10} weight="700" color={c.accentText}>
                {`PASS: ${DEMO_PASSWORD}`}
              </Txt>
            </View>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {DEMO_ACCOUNTS.map((a) => {
              const col = toneColor(a.tone);
              return (
                <Pressable
                  key={a.email}
                  onPress={() => {
                    setEmail(a.email);
                    setPassword(DEMO_PASSWORD);
                    setError(null);
                  }}
                  style={{
                    width: "31%",
                    flexGrow: 1,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: alpha(col, 0.2),
                    backgroundColor: alpha(col, 0.1),
                  }}
                >
                  <Txt size={12} weight="700" color={col}>
                    {a.label}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </AuthLayout>
  );
}
