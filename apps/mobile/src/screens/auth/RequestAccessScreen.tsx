import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Banner, Button, Field, Txt } from "../../components/ui";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { usePrefs } from "../../prefs";
import type { AuthStackParams } from "../../navigation/types";
import { AuthLayout, StatusCard } from "./shared";

export function RequestAccessScreen() {
  const { palette: c } = usePrefs();
  const nav = useNavigation<NativeStackNavigationProp<AuthStackParams>>();
  const [organizationName, setOrg] = useState("");
  const [contactName, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [edition, setEdition] = useState<"EDUCATION" | "BUSINESS">("EDUCATION");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const disabled =
    busy || organizationName.trim().length < 2 || contactName.trim().length < 2 || !email;

  async function onSubmit() {
    if (disabled) return;
    setError(null);
    setBusy(true);
    try {
      await Api.requestAccess({
        organizationName: organizationName.trim(),
        contactName: contactName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || undefined,
        edition,
      });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "too_many_requests"
          ? "Too many requests. Try again later."
          : err instanceof ApiError && err.code !== "network"
            ? err.message
            : "Could not reach the server. Please check your connection.",
      );
    } finally {
      setBusy(false);
    }
  }

  const back = () => nav.navigate("Login");

  return (
    <AuthLayout
      title="Request access"
      subtitle="eALIF reviews every request. Confirm your email and we will contact you with pricing and activation."
    >
      {done ? (
        <View style={{ gap: 24 }}>
          <StatusCard tone="ok" title="Check your email">
            {`We sent a confirmation link to ${email}. Your request reaches our team once you confirm it.`}
          </StatusCard>
          <Button title="Back to Sign In" onPress={back} />
        </View>
      ) : (
        <>
          <Field label="Organisation" value={organizationName} onChangeText={setOrg} />
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
            {(["EDUCATION", "BUSINESS"] as const).map((e) => (
              <Pressable
                key={e}
                onPress={() => setEdition(e)}
                style={{
                  flex: 1,
                  padding: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  alignItems: "center",
                  borderColor: edition === e ? c.accent : c.border,
                }}
              >
                <Txt size={13} weight="700" color={edition === e ? c.accent : undefined}>
                  {e === "EDUCATION" ? "University" : "Business"}
                </Txt>
              </Pressable>
            ))}
          </View>
          <Field label="Your name" value={contactName} onChangeText={setName} />
          <Field
            label="Work email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            onSubmitEditing={onSubmit}
          />
          {error ? (
            <View style={{ marginBottom: 16 }}>
              <Banner tone="danger">{error}</Banner>
            </View>
          ) : null}
          <Button title="Send request" onPress={onSubmit} busy={busy} disabled={disabled} />
          <Pressable onPress={back} style={{ paddingVertical: 16, alignItems: "center" }}>
            <Txt size={12} muted>
              Back to login
            </Txt>
          </Pressable>
        </>
      )}
    </AuthLayout>
  );
}
