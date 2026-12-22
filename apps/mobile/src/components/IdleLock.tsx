import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, PanResponder, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../prefs";
import { request } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { Button, Field, Txt } from "./ui";

const IDLE_MS = 5 * 60_000;

/** Wraps the app: after 5 minutes without a touch (or 5 minutes in the background) a lock screen asks for the password. */
export function IdleLock({ children }: { children: React.ReactNode }) {
  const { palette: c } = usePrefs();
  const { user, logout } = useAuth();
  const [locked, setLocked] = useState(false);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef(Date.now());
  const lockedRef = useRef(false);

  const lock = useCallback(() => {
    lockedRef.current = true;
    setLocked(true);
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      if (!lockedRef.current && Date.now() - last.current > IDLE_MS) lock();
    }, 10_000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && !lockedRef.current && Date.now() - last.current > IDLE_MS) lock();
      if (s !== "active") last.current = Math.min(last.current, Date.now());
    });
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [lock]);

  // Watches touches without taking them from the screen underneath.
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        if (!lockedRef.current) last.current = Date.now();
        return false;
      },
      onMoveShouldSetPanResponderCapture: () => {
        if (!lockedRef.current) last.current = Date.now();
        return false;
      },
    }),
  ).current;

  async function unlock() {
    setBusy(true);
    setErr("");
    try {
      await request("/auth/unlock", { method: "POST", body: { password: pw } });
      setPw("");
      last.current = Date.now();
      lockedRef.current = false;
      setLocked(false);
    } catch {
      setErr("That password is not right. Try again, or sign out.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1 }} {...pan.panHandlers}>
      {children}
      {locked && user && (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: c.app,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <View style={{ width: "100%", maxWidth: 380, gap: 14, alignItems: "center" }}>
            <View
              style={{
                width: 60,
                height: 60,
                borderRadius: 30,
                backgroundColor: c.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="lock-closed" size={26} color={c.accentText} />
            </View>
            <Txt style={{ fontSize: 20, fontWeight: "800" }}>Screen locked</Txt>
            <Txt style={{ textAlign: "center", opacity: 0.7 }}>
              You were away for a while. Enter your password to continue.
            </Txt>
            <View style={{ width: "100%" }}>
              <Field
                value={pw}
                onChangeText={setPw}
                secure
                placeholder="Password"
                autoCapitalize="none"
                error={err || null}
              />
            </View>
            <Button title="Unlock" onPress={() => void unlock()} busy={busy} disabled={!pw} />
            <Button title="Sign out instead" variant="ghost" onPress={() => void logout()} />
          </View>
        </View>
      )}
    </View>
  );
}
