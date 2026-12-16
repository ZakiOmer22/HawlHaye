import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../../api/endpoints";
import { reviewTasks } from "../../api/tasks";
import type { Task } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, Empty, ErrorState, Pill, Screen, Txt } from "../../components/ui";
import { ReasonModal } from "../../components/TaskUI";
import { formatDate } from "../../lib/format";
import { useLoad } from "../../lib/useLoad";
import { usePrefs } from "../../prefs";
import {
  AlertLine,
  CountBadge,
  ListSkeleton,
  PageHeader,
  canDecideReview,
  useErrText,
  useNav,
} from "./common";

export function ReviewScreen() {
  const { t, palette: c } = usePrefs();
  const { user } = useAuth();
  const nav = useNav();
  const errText = useErrText();
  const canDecide = user ? canDecideReview(user.role) : false;
  const { data, error, loading, refreshing, reload, silentReload } = useLoad(async () => {
    const res = await reviewTasks();
    return [...res].sort(
      (a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime(),
    );
  }, []);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingReturn, setPendingReturn] = useState<Task | null>(null);

  // Same 15 s refresh the web page does.
  useEffect(() => {
    const id = setInterval(() => void silentReload(), 15000);
    return () => clearInterval(id);
  }, [silentReload]);

  async function execute(task: Task, to: "COMPLETED" | "IN_PROGRESS", reason?: string) {
    setBusyId(task.id);
    setActionError(null);
    try {
      await Api.transition(task.id, to, reason);
      if (to === "IN_PROGRESS") setPendingReturn(null);
      await silentReload();
    } catch (e) {
      setActionError(errText(e, t("review.error.action")));
    } finally {
      setBusyId(null);
    }
  }

  const wait = useMemo(
    () => (iso: string) => {
      const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
      const label =
        days === 0
          ? t("review.wait.today")
          : days === 1
            ? t("review.wait.oneDay")
            : t("review.wait.days", { days });
      const color = days >= 5 ? c.red : days >= 3 ? c.amber : days >= 1 ? c.blue : c.emerald;
      return { label, color };
    },
    [t, c],
  );

  if (error && !data)
    return (
      <Screen pad={false}>
        <ErrorState
          title={t("review.error.load")}
          message={error}
          onRetry={() => void reload()}
          retryLabel={t("common.retry")}
        />
      </Screen>
    );

  return (
    <Screen pad={false}>
      <FlatList
        data={data ?? []}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void reload()}
            tintColor={c.accent}
          />
        }
        ListHeaderComponent={
          <View>
            <PageHeader
              eyebrow={t("review.title")}
              title={t("review.heading")}
              subtitle={t("review.subtitle")}
              below={
                <View style={{ gap: 10 }}>
                  {user && !canDecide ? (
                    <Txt size={12} weight="700" color={c.accent}>
                      View only: the Dean or Deputy accepts or returns work.
                    </Txt>
                  ) : null}
                  {data ? <CountBadge value={data.length} label={t("review.pending")} /> : null}
                </View>
              }
            />
            {actionError ? <AlertLine message={actionError} /> : null}
          </View>
        }
        ListEmptyComponent={
          loading || !data ? (
            <ListSkeleton rows={3} height={150} />
          ) : (
            <Empty
              icon="checkmark-circle-outline"
              title={t("review.empty.title")}
              subtitle={t("review.empty.desc")}
            />
          )
        }
        renderItem={({ item: task }) => {
          const busy = busyId === task.id;
          const w = wait(task.updatedAt);
          const over = !!task.dueDate && new Date(task.dueDate) < new Date();
          return (
            <Card style={{ gap: 12, opacity: busy ? 0.6 : 1 }}>
              <View
                style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
              >
                <View
                  style={{
                    backgroundColor: c.app,
                    borderColor: c.border,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <Txt size={11} weight="700" muted tracking={0.05}>
                    {task.code}
                  </Txt>
                </View>
                {task.category ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      backgroundColor: c.app,
                      borderColor: c.border,
                      borderWidth: 1,
                      borderRadius: 6,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                    }}
                  >
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: task.category.color || c.muted,
                      }}
                    />
                    <Txt size={10} weight="700" muted>
                      {task.category.name}
                    </Txt>
                  </View>
                ) : null}
                <Pill label={w.label} color={w.color} />
              </View>
              <Pressable
                onPress={() => nav.navigate("TaskDetail", { id: task.id })}
                accessibilityRole="button"
              >
                <Txt size={18} weight="700" numberOfLines={2}>
                  {task.title}
                </Txt>
              </Pressable>
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons name="person-outline" size={14} color={c.faint} />
                  <Txt size={12} weight="700">
                    {task.owner?.fullName ?? t("review.table.unknown")}
                  </Txt>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons name="calendar-outline" size={14} color={c.faint} />
                  <Txt size={12} weight="700" color={over ? c.red : c.primary}>
                    {task.dueDate ? formatDate(task.dueDate) : t("review.table.none")}
                  </Txt>
                </View>
              </View>
              {canDecide ? (
                <View
                  style={{
                    flexDirection: "row",
                    gap: 8,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderTopColor: c.border,
                  }}
                >
                  <Button
                    title={t("review.action.accept")}
                    icon="checkmark-circle-outline"
                    busy={busy}
                    disabled={!!busyId}
                    onPress={() => void execute(task, "COMPLETED")}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title={t("review.action.return")}
                    icon="arrow-undo-outline"
                    variant="danger"
                    disabled={!!busyId}
                    onPress={() => setPendingReturn(task)}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : null}
            </Card>
          );
        }}
      />
      <ReasonModal
        visible={!!pendingReturn}
        title={t("review.return.title")}
        description={t("review.return.desc")}
        placeholder={t("review.return.placeholder")}
        minLength={5}
        busy={!!busyId}
        submitLabel={busyId ? t("review.return.submitting") : t("review.return.submit")}
        hint={(rem) =>
          rem > 0 ? t("review.return.minChars", { count: rem }) : t("review.return.ready")
        }
        onClose={() => {
          if (!busyId) setPendingReturn(null);
        }}
        onSubmit={(reason) => {
          if (pendingReturn) void execute(pendingReturn, "IN_PROGRESS", reason);
        }}
      />
    </Screen>
  );
}
