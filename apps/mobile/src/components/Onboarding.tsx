import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../api/endpoints";
import { roleLabel, termFor } from "../i18n";
import { useAuth } from "../auth/AuthContext";
import { usePrefs } from "../prefs";
import { alpha } from "../theme";
import { Button, Txt } from "./ui";

type Slide = { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; tint: string };

/** First-run walkthrough. Shown once per account (server-side flag shared with the web tour). */
export function Onboarding() {
  const { palette: c, edition } = usePrefs();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const [show, setShow] = useState(false);
  const [i, setI] = useState(0);
  const pager = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    let live = true;
    Api.onboardingStatus()
      .then((r) => live && setShow(!r.completed))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!show || !user) return null;
  const org = user.organization?.name ?? "your organisation";
  const first = user.fullName.split(" ")[0];
  const role = roleLabel(user.role, edition);
  const canCreate = [
    "DEAN",
    "DEPUTY",
    "FACULTY_COORDINATOR",
    "LABS_COORDINATOR",
    "ADMINISTRATOR",
  ].includes(user.role);

  const slides: Slide[] = [
    {
      icon: "hand-right-outline",
      tint: "accent",
      title: `Welcome, ${first}`,
      body: `You're signed in to ${org} as ${role}. Here is a 30-second look at how HAWLHAYE works.`,
    },
    {
      icon: "albums-outline",
      tint: "blue",
      title: "Tasks flow through six stages",
      body: "The Board groups every task by stage, from New to Completed. Tap a task to open it, comment, attach files and move it forward.",
    },
    {
      icon: "checkmark-done-outline",
      tint: "emerald",
      title: canCreate ? "Create and delegate" : "Your work, in one list",
      body: canCreate
        ? "Create tasks with a category, priority and due date, then delegate them. Review submitted work from the Review queue."
        : "My Tasks shows everything assigned to you. Update the status as you progress and submit for review when done.",
    },
    {
      icon: "notifications-outline",
      tint: "amber",
      title: "Stay in the loop",
      body: "Notifications tell you the moment something is assigned, commented on or approved. Everything is recorded in an audit trail.",
    },
    {
      icon: "shield-checkmark-outline",
      tint: "accent",
      title: "Keep your account safe",
      body: "Turn on two-factor authentication or a passkey in Profile → Security, and pick your language and theme there too.",
    },
  ];
  const all = slides.map((x) => ({
    ...x,
    title: termFor(edition, x.title),
    body: termFor(edition, x.body),
  }));
  const last = i === all.length - 1;
  const heroH = Math.round(Math.min(340, Math.max(220, width * 0.7)));
  const tintOf = (k: string) => (c as unknown as Record<string, string>)[k] ?? c.accent;

  async function finish() {
    setShow(false);
    await Api.onboardingComplete().catch(() => undefined);
  }
  const go = (k: number) => {
    const n = Math.max(0, Math.min(all.length - 1, k));
    setI(n);
    pager.current?.scrollTo({ x: n * width, animated: true });
  };
  const onSwipe = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setI(Math.round(e.nativeEvent.contentOffset.x / width));

  return (
    <Modal visible animationType="slide" statusBarTranslucent onRequestClose={finish}>
      <View style={{ flex: 1, backgroundColor: c.app }}>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onSwipe}
          style={{ flex: 1 }}
        >
          {all.map((s, k) => {
            const tc = tintOf(s.tint);
            return (
              <View key={k} style={{ width }}>
                <LinearGradient
                  colors={[alpha(tc, 0.55), alpha(tc, 0.08)]}
                  style={{ height: heroH, alignItems: "center", justifyContent: "center" }}
                >
                  <View
                    style={{
                      position: "absolute",
                      top: -40,
                      right: -40,
                      height: 180,
                      width: 180,
                      borderRadius: 90,
                      backgroundColor: alpha("#ffffff", 0.07),
                    }}
                  />
                  <View
                    style={{
                      position: "absolute",
                      bottom: -30,
                      left: -20,
                      height: 120,
                      width: 120,
                      borderRadius: 60,
                      backgroundColor: alpha("#ffffff", 0.06),
                    }}
                  />
                  <View
                    style={{
                      height: 112,
                      width: 112,
                      borderRadius: 56,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: c.app,
                      borderWidth: 3,
                      borderColor: alpha(tc, 0.7),
                    }}
                  >
                    <Ionicons name={s.icon} size={52} color={tc} />
                  </View>
                </LinearGradient>
                <View
                  style={{
                    flex: 1,
                    marginTop: -28,
                    borderTopLeftRadius: 32,
                    borderTopRightRadius: 32,
                    backgroundColor: c.app,
                    paddingHorizontal: 28,
                    paddingTop: 32,
                  }}
                >
                  <Txt size={12} weight="800" upper tracking={0.2} color={tc}>
                    {k + 1} / {all.length}
                  </Txt>
                  <Txt size={28} weight="900" style={{ marginTop: 8 }}>
                    {s.title}
                  </Txt>
                  <Txt size={16} muted style={{ marginTop: 12, lineHeight: 24 }}>
                    {s.body}
                  </Txt>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {/* Stories-style progress + skip, floating over the hero */}
        <SafeAreaView edges={["top"]} style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
          <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingTop: 8 }}>
            {all.map((_, k) => (
              <Pressable key={k} onPress={() => go(k)} hitSlop={6} style={{ flex: 1 }}>
                <View
                  style={{
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: k <= i ? c.accent : alpha(c.muted, 0.35),
                  }}
                />
              </Pressable>
            ))}
          </View>
          <View style={{ alignItems: "flex-end", paddingHorizontal: 20, paddingTop: 12 }}>
            <Pressable onPress={finish} hitSlop={12}>
              <Txt size={14} weight="800" color={c.secondary}>
                Skip
              </Txt>
            </Pressable>
          </View>
        </SafeAreaView>

        <SafeAreaView
          edges={["bottom"]}
          style={{ paddingHorizontal: 24, paddingBottom: 8, backgroundColor: c.app }}
        >
          <View style={{ flexDirection: "row", gap: 12 }}>
            {i > 0 ? (
              <View style={{ flex: 1 }}>
                <Button title="Back" onPress={() => go(i - 1)} variant="secondary" />
              </View>
            ) : null}
            <View style={{ flex: 2 }}>
              <Button
                title={last ? "Let's go" : "Next"}
                icon={last ? "rocket-outline" : "arrow-forward"}
                onPress={() => (last ? void finish() : go(i + 1))}
              />
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
