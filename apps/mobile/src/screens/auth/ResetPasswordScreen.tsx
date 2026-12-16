import React, { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, Button, Field } from "../../components/ui";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import type { AuthStackParams } from "../../navigation/types";
import { AuthLayout, POLICY, RuleList, StatusCard } from "./shared";

export function ResetPasswordScreen() {
  const nav = useNavigation<NativeStackNavigationProp<AuthStackParams>>();
  const route = useRoute<RouteProp<AuthStackParams, "ResetPassword">>();
  const token = route.params?.token ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const rules = useMemo(() => POLICY.map((r) => ({ ...r, ok: r.test(password) })), [password]);
  const match = password.length > 0 && password === confirm;
  const canSubmit = !submitting && rules.every((r) => r.ok) && match;

  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => nav.navigate("Login"), 2000);
    return () => clearTimeout(id);
  }, [done, nav]);

  async function onSubmit() {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      await Api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        switch (err.code) {
          case "invalid_token":
            setError("This reset link is invalid or has expired. Request a new one.");
            break;
          case "validation_failed":
            setError(err.message || "Password does not meet requirements.");
            break;
          case "too_many_requests":
            setError("Too many attempts. Wait a few minutes and try again.");
            break;
          case "network":
            setError("Could not reach the server. Please check your connection.");
            break;
          default:
            setError(err.message || "Could not reset password.");
        }
      } else {
        setError("Could not reach the server. Please check your connection.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  let body: React.ReactNode;
  if (token.length < 32) {
    body = (
      <View style={{ gap: 24 }}>
        <StatusCard tone="danger" title="Invalid reset link">
          This page requires a valid reset token. Request a new link or contact the CECIT
          Administrator.
        </StatusCard>
        <Button title="Request a New Link" onPress={() => nav.navigate("ForgotPassword")} />
      </View>
    );
  } else if (done) {
    body = (
      <View style={{ gap: 24 }}>
        <StatusCard tone="ok" title="Password updated">
          All previous sessions have been signed out. Redirecting to sign in…
        </StatusCard>
        <Button title="Sign In Now" onPress={() => nav.navigate("Login")} />
      </View>
    );
  } else {
    body = (
      <>
        <Field
          label="New password"
          icon="lock-closed-outline"
          secure
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            if (error) setError(null);
          }}
          placeholder="••••••••••••"
          maxLength={128}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          autoFocus
        />
        <RuleList rules={rules} />
        <Field
          label="Confirm password"
          icon="lock-closed-outline"
          secure
          value={confirm}
          onChangeText={(v) => {
            setConfirm(v);
            if (error) setError(null);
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
        <Button title="Reset Password" onPress={onSubmit} busy={submitting} disabled={!canSubmit} />
      </>
    );
  }

  return (
    <AuthLayout
      title="Set a new password."
      subtitle="Choose a strong password you don't use anywhere else. Your reset link can only be used once."
    >
      {body}
    </AuthLayout>
  );
}
