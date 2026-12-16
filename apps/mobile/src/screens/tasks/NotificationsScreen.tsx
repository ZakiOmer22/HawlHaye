import React, { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { loadNotifications, markAllNotificationsRead, type AppNotification } from "../../api/tasks";
import { Card, Empty, ErrorState, Screen, Txt } from "../../components/ui";
import { useRealtime } from "../../realtime/RealtimeProvider";
import { useLoad } from "../../lib/useLoad";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { ListSkeleton, PageHeader, SquareBtn, useNav } from "./common";

const keyOf = (n: AppNotification, i: number) => n.id ?? `${n.createdAt ?? ""}-${i}`;
/** Same rule as the web's safeInternalLink: same-origin absolute paths only. */
const safeLink = (l: unknown): string | null =>
  typeof l === "string" && /^\/(?!\/)[^\s]*$/.test(l) ? l : null;

export function NotificationsScreen() {
  const { t, palette: c } = usePrefs();
  const nav = useNav();
  const { markAllRead } = useRealtime();
  const { data, error, loading, refreshing, reload } = useLoad(loadNotifications, []);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const marked = useRef(false);

  // Like the web bell: items unread on open stay highlighted while everything is saved as read.
  useEffect(() => {
    if (!data || marked.current) return;
    marked.current = true;
    setFresh(new Set(data.items.filter((n) => !n.readAt).map(keyOf)));
    if (data.unreadCount > 0) {
      markAllRead();
      void markAllNotificationsRead().catch(() => undefined);
    }
  }, [data, markAllRead]);

  function open(n: AppNotification) {
    const link = safeLink(n.link);
    if (!link) return;
    const m = link.match(/^\/tasks\/([\w-]+)/);
    if (m?.[1]) nav.navigate("TaskDetail", { id: m[1] });
    else if (link.startsWith("/review")) nav.navigate("Review");
    else if (link.startsWith("/delegations")) nav.navigate("Delegations");
    else if (link.startsWith("/board")) nav.navigate("Board");
    else if (link.startsWith("/my-tasks")) nav.navigate("MyTasks");
    else if (link.startsWith("/support")) nav.navigate("Support");
    else nav.navigate("Dashboard");
  }

  if (error && !data)
    return (
      <Screen pad={false}>
        <ErrorState
          title={t("error.generic")}
          message={error}
          onRetry={() => void reload()}
          retryLabel={t("common.retry")}
        />
      </Screen>
    );

  const items = data?.items ?? [];
  return (
    <Screen pad={false}>
      <FlatList
        data={items}
        keyExtractor={keyOf}
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 10 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void reload()}
            tintColor={c.accent}
          />
        }
        ListHeaderComponent={
          <PageHeader
            title="Notifications"
            right={
              <SquareBtn
                icon="refresh"
                label={t("common.refresh")}
                onPress={() => void reload()}
                busy={refreshing}
              />
            }
          />
        }
        ListEmptyComponent={
          loading || !data ? (
            <ListSkeleton rows={6} height={72} />
          ) : (
            <Empty icon="file-tray-outline" title="No notifications yet" />
          )
        }
        renderItem={({ item, index }) => {
          const isFresh = fresh.has(keyOf(item, index));
          return (
            <Pressable onPress={() => open(item)} accessibilityRole="button">
              <Card
                style={{ padding: 14, backgroundColor: isFresh ? alpha(c.accent, 0.08) : c.panel }}
              >
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={18}
                    color={isFresh ? c.accent : c.muted}
                    style={{ marginTop: 2 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Txt size={14} weight="700">
                      {item.title}
                    </Txt>
                    <Txt size={12} muted style={{ marginTop: 2 }}>
                      {item.message}
                    </Txt>
                    {item.createdAt ? (
                      <Txt size={10} color={c.faint} style={{ marginTop: 6 }}>
                        {new Date(item.createdAt).toLocaleString()}
                      </Txt>
                    ) : null}
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
