import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, Button, Field, Txt } from "../../components/ui";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import type { AuthStackParams } from "../../navigation/types";
import { AuthLayout, StatusCard } from "./shared";

export function ForgotPasswordScreen() {
  const nav = useNavigation<NativeStackNavigationProp<AuthStackParams>>();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    if (submitting || !email) return;
    setError(null);
    setSubmitting(true);
    try {
      await Api.forgotPassword(email.trim().toLowerCase());
      // The endpoint always succeeds; we never reveal whether the email exists.
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "too_many_requests") {
        setError("Too many requests. Wait a few minutes and try again.");
      } else {
        setError("Could not reach the server. Please check your connection.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const back = () => nav.navigate("Login");

  return (
    <AuthLayout
      title="Forgot password?"
      subtitle="Enter the email address on your account. If an account exists, we'll send a password reset link."
    >
      {sent ? (
        <View style={{ gap: 24 }}>
          <StatusCard tone="ok" title="Check your email">
            {`If ${email} matches an account, a reset link is on its way. The link expires in 60 minutes.`}
          </StatusCard>
          <Txt size={14} muted>
            {"Didn't receive it? Contact the "}
            <Txt size={14} weight="700">
              CECIT Administrator
            </Txt>
            {" for a manual reset."}
          </Txt>
          <Button title="Back to Sign In" onPress={back} />
        </View>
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
            autoFocus
            returnKeyType="send"
            onSubmitEditing={onSubmit}
          />
          {error ? (
            <View style={{ marginBottom: 16 }}>
              <Banner tone="danger">{error}</Banner>
            </View>
          ) : null}
          <Button title="Send Reset Link" onPress={onSubmit} busy={submitting} disabled={!email} />
          <Pressable onPress={back} style={{ paddingVertical: 16, alignItems: "center" }}>
            <Txt size={14} weight="700" muted>
              ← Back to sign in
            </Txt>
          </Pressable>
        </>
      )}
    </AuthLayout>
  );
}
