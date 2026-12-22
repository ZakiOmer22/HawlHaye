import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../prefs";
import { alpha } from "../theme";
import { data as apiData } from "../api/client";
import { getItem, setItem } from "../lib/storage";
import { Txt } from "./ui";

type Upd = { id: string; version: string; title: string; stage: string };
const SEEN_KEY = "hawl.updates.seen";

/** Newest released platform update, shown once until dismissed. */
export function UpdateBanner() {
  const { palette: c } = usePrefs();
  const [upd, setUpd] = useState<Upd | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const rows = await apiData<Upd[]>("/updates");
        const top = rows[0];
        if (!alive || !top) return;
        const seen = await getItem(SEEN_KEY).catch(() => null);
        if (seen !== top.id) setUpd(top);
      } catch {
        /* offline or not signed in: no banner */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!upd) return null;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 9,
        backgroundColor: alpha(c.accent, 0.14),
        borderBottomWidth: 1,
        borderBottomColor: alpha(c.accent, 0.3),
      }}
    >
      <Ionicons name="megaphone-outline" size={16} color={c.accent} />
      <View style={{ flex: 1 }}>
        <Txt size={13} numberOfLines={2}>
          <Txt size={13} weight="800">
            {upd.stage === "SANDBOX" ? "Sandbox: " : "New: "}
          </Txt>
          {upd.title} (v{upd.version})
        </Txt>
      </View>
      <Pressable
        hitSlop={10}
        accessibilityLabel="Dismiss"
        onPress={() => {
          void setItem(SEEN_KEY, upd.id).catch(() => {});
          setUpd(null);
        }}
      >
        <Ionicons name="close" size={18} color={c.accent} />
      </Pressable>
    </View>
  );
}
