import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Button, Field, Spinner, Txt } from "../../components/ui";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import type { AuthStackParams } from "../../navigation/types";
import { AuthLayout } from "./shared";

export function AcceptInviteScreen() {
  const { palette: c } = usePrefs();
  const nav = useNavigation<NativeStackNavigationProp<AuthStackParams>>();
  const route = useRoute<RouteProp<AuthStackParams, "AcceptInvite">>();
  const token = route.params?.token ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(
    token ? null : "This invitation link is invalid or missing a token.",
  );
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  const isLengthValid = password.length >= 12 && password.length <= 128;
  const hasNumber = /\d/.test(password) && /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasMatch = password === confirm && confirm.length > 0;
  const isValid = isLengthValid && hasNumber && hasMatch;

  useEffect(() => {
    if (!success) return;
    const id = setTimeout(() => nav.navigate("Login"), 3000);
    return () => clearTimeout(id);
  }, [success, nav]);

  async function onSubmit() {
    if (!isValid || !token || busy) return;
    setBusy(true);
    setError(null);
    try {
      await Api.acceptInviteWeb(token, password);
      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "invalid_invite" || err.code === "invalid_token") {
          setError(
            "This invitation has expired or is no longer valid. Please contact your administrator.",
          );
        } else if (err.code === "network") {
          setError("Could not reach the server. Please try again.");
        } else {
          setError(err.message || "Failed to accept invitation.");
        }
      } else {
        setError("Could not reach the server. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  const rules = [
    { key: "len", ok: isLengthValid, label: "At least 12 characters" },
    { key: "case", ok: hasNumber, label: "Upper, lower case and a number" },
    { key: "match", ok: hasMatch, label: "Passwords match" },
  ];

  return (
    <AuthLayout
      icon="shield-checkmark-outline"
      title="Set up your account."
      subtitle="You've been invited to HAWLHAYE. Create a secure password to continue."
    >
      {error && !success ? (
        <View
          accessibilityRole="alert"
          style={{
            marginBottom: 24,
            alignItems: "center",
            gap: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: alpha(c.red, 0.2),
            backgroundColor: alpha(c.red, 0.1),
            padding: 16,
          }}
        >
          <Ionicons name="alert-circle-outline" size={24} color={c.red} />
          <Txt size={14} weight="700" color={c.red} align="center">
            {error}
          </Txt>
          {error.includes("expired") || !token ? (
            <Pressable onPress={() => nav.navigate("Login")} hitSlop={10} style={{ marginTop: 4 }}>
              <Txt size={12} weight="700" color={c.accent}>
                Return to login
              </Txt>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {success ? (
        <View
          style={{
            alignItems: "center",
            gap: 20,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: alpha(c.emerald, 0.2),
            backgroundColor: alpha(c.emerald, 0.1),
            padding: 32,
          }}
        >
          <Ionicons name="checkmark-circle-outline" size={48} color={c.emerald} />
          <View style={{ alignItems: "center", gap: 8 }}>
            <Txt size={18} weight="700">
              Account activated!
            </Txt>
            <Txt size={14} color={alpha(c.emerald, 0.8)}>
              Redirecting to login...
            </Txt>
          </View>
          <Spinner size="small" />
        </View>
      ) : null}

      {!success && token ? (
        <>
          <Field
            label="New Password"
            secure
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            autoFocus
          />
          <Field
            label="Confirm Password"
            secure
            value={confirm}
            onChangeText={setConfirm}
            placeholder="••••••••"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={onSubmit}
          />
          <View
            style={{
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.panel,
              padding: 16,
              gap: 8,
              marginBottom: 12,
            }}
          >
            <Txt size={10} weight="700" tracking={0.1} upper muted style={{ marginBottom: 4 }}>
              Password Requirements
            </Txt>
            {rules.map((r) => (
              <View key={r.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View
                  style={{
                    height: 6,
                    width: 6,
                    borderRadius: 3,
                    backgroundColor: r.ok ? c.emerald : c.border,
                  }}
                />
                <Txt size={12} color={r.ok ? c.emerald : c.faint}>
                  {r.label}
                </Txt>
              </View>
            ))}
          </View>
          <Button title="Activate Account" onPress={onSubmit} busy={busy} disabled={!isValid} />
        </>
      ) : null}
    </AuthLayout>
  );
}
