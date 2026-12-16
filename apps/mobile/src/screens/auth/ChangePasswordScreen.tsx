import React, { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, Button, Field, Txt } from "../../components/ui";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { usePrefs } from "../../prefs";
import type { MainStackParams } from "../../navigation/types";
import { AuthLayout, POLICY, RuleList } from "./shared";

/** `forced` = first-login / password-rotation gate rendered by RootNavigator outside the Shell. */
export function ChangePasswordScreen({ forced = false }: { forced?: boolean }) {
  const { palette: c } = usePrefs();
  const { refresh, logout } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<MainStackParams>>();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const rules = useMemo(() => POLICY.map((r) => ({ ...r, ok: r.test(next) })), [next]);
  const match = next.length > 0 && next === confirm;
  const sameAsCurrent = current.length > 0 && next.length > 0 && current === next;
  const canSubmit =
    !submitting && current.length > 0 && rules.every((r) => r.ok) && match && !sameAsCurrent;

  async function onSubmit() {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      await Api.changePassword(current, next);
      // Clears mustChangePassword in AuthContext (RootNavigator then mounts the main app when forced).
      await refresh();
      if (!forced) {
        if (nav.canGoBack()) nav.goBack();
        else nav.navigate("Board");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        switch (err.code) {
          case "invalid_credentials":
            setError("Current password is incorrect.");
            break;
          case "validation_failed":
            setError(err.message || "Password does not meet requirements.");
            break;
          case "csrf_failed":
            setError("Session expired. Please sign in again.");
            break; // the API client's session-lost handler returns the user to sign in
          case "too_many_requests":
            setError("Too many attempts. Wait a few minutes and try again.");
            break;
          case "network":
            setError("Could not reach the server. Please check your connection.");
            break;
          default:
            setError(err.message || "Could not change password.");
        }
      } else {
        setError("Could not reach the server. Please check your connection.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const clear = () => {
    if (error) setError(null);
  };

  return (
    <AuthLayout
      hideBrand={!forced}
      title="Change password."
      subtitle="Choose a strong password you don't use anywhere else. Other devices signed into your account will be signed out."
      footer={
        <Txt
          size={12}
          weight="500"
          color={c.faint}
          align="center"
          style={{ marginTop: 32, lineHeight: 24 }}
        >
          {"Forgot your current password?\nContact the CECIT Administrator to reset it."}
        </Txt>
      }
    >
      <Field
        label="Current password"
        icon="lock-closed-outline"
        secure
        value={current}
        onChangeText={(v) => {
          setCurrent(v);
          clear();
        }}
        placeholder="Enter your current password"
        maxLength={200}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
      />
      <Field
        label="New password"
        icon="lock-closed-outline"
        secure
        value={next}
        onChangeText={(v) => {
          setNext(v);
          clear();
        }}
        placeholder="••••••••••••"
        maxLength={128}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <RuleList rules={rules} />
      {sameAsCurrent ? (
        <View style={{ marginTop: -8, marginBottom: 16 }}>
          <Txt size={12} weight="500" color={c.amber}>
            ! New password must differ from current password
          </Txt>
        </View>
      ) : null}
      <Field
        label="Confirm new password"
        icon="lock-closed-outline"
        secure
        value={confirm}
        onChangeText={(v) => {
          setConfirm(v);
          clear();
        }}
        placeholder="Re-enter your new password"
        maxLength={128}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        error={confirm.length > 0 && !match ? "Passwords do not match" : null}
        onSubmitEditing={onSubmit}
      />
      {error ? (
        <View style={{ marginBottom: 16 }}>
          <Banner tone="danger">{error}</Banner>
        </View>
      ) : null}
      <Button title="Update Password" onPress={onSubmit} busy={submitting} disabled={!canSubmit} />
      {forced ? (
        <Pressable
          onPress={() => void logout()}
          disabled={submitting}
          style={{ paddingVertical: 16, alignItems: "center" }}
        >
          <Txt size={14} weight="700" muted>
            Sign out
          </Txt>
        </Pressable>
      ) : (
        <Button
          title="Cancel"
          variant="secondary"
          onPress={() => (nav.canGoBack() ? nav.goBack() : nav.navigate("Board"))}
          disabled={submitting}
          style={{ marginTop: 12 }}
        />
      )}
    </AuthLayout>
  );
}
