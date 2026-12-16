import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Task } from "../../api/types";
import { myTasks } from "../../api/tasks";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, Chip, Empty, ErrorState, Screen, Txt } from "../../components/ui";
import { StatusBadge } from "../../components/TaskUI";
import { useLoad } from "../../lib/useLoad";
import { formatDate, isOverdue } from "../../lib/format";
import { usePrefs } from "../../prefs";
import type { TranslationKey } from "../../i18n";
import {
  ListSkeleton,
  Chevron,
  PageHeader,
  SearchBar,
  SquareBtn,
  canCreateTasks,
  useNav,
} from "./common";

type Filter = "all" | "active" | "completed";
const FILTER_KEY: Record<Filter, TranslationKey> = {
  all: "myTasks.filter.all",
  active: "myTasks.filter.active",
  completed: "myTasks.filter.completed",
};
type GroupKey = "overdue" | "today" | "upcoming" | "noDate";
const GROUPS: GroupKey[] = ["overdue", "today", "upcoming", "noDate"];

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

type Item =
  { kind: "head"; key: GroupKey; count: number } | { kind: "task"; key: string; task: Task };

export function MyTasksScreen() {
  const { t, palette: c } = usePrefs();
  const { user } = useAuth();
  const nav = useNav();
  const { data, error, loading, refreshing, reload } = useLoad(myTasks, []);
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const canCreate = user ? canCreateTasks(user.role) : false;

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = data.filter((task) => {
      if (filter === "active" && task.status === "COMPLETED") return false;
      if (filter === "completed" && task.status !== "COMPLETED") return false;
      if (q && !task.title.toLowerCase().includes(q) && !task.code.toLowerCase().includes(q))
        return false;
      return true;
    });
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const g: Record<GroupKey, Task[]> = { overdue: [], today: [], upcoming: [], noDate: [] };
    list.forEach((task) => {
      if (!task.dueDate) return void g.noDate.push(task);
      const due = new Date(task.dueDate);
      if (due < now) g.overdue.push(task);
      else if (sameDay(due, now)) g.today.push(task);
      else g.upcoming.push(task);
    });
    const out: Item[] = [];
    for (const key of GROUPS) {
      const arr = g[key].sort((a, b) => {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });
      if (arr.length === 0) continue;
      out.push({ kind: "head", key, count: arr.length });
      arr.forEach((task) => out.push({ kind: "task", key: task.id, task }));
    }
    return out;
  }, [data, filter, search]);

  const goBoard = () => nav.navigate("Board");

  const header = (
    <View>
      <PageHeader
        eyebrow={t("myTasks.personalQueue")}
        title={t("myTasks.title")}
        right={
          <>
            <SquareBtn
              icon="refresh"
              label={t("common.refresh")}
              onPress={() => void reload()}
              busy={refreshing}
            />
            {canCreate ? (
              <Button
                title={t("dashboard.newTask")}
                icon="add"
                onPress={goBoard}
                style={{ flex: 1 }}
              />
            ) : null}
          </>
        }
      />
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
        {(Object.keys(FILTER_KEY) as Filter[]).map((f) => (
          <Chip
            key={f}
            label={t(FILTER_KEY[f])}
            active={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </View>
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder={t("myTasks.searchPlaceholder")}
      />
    </View>
  );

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

  return (
    <Screen pad={false}>
      <FlatList
        data={items}
        keyExtractor={(i) => (i.kind === "head" ? `h-${i.key}` : i.key)}
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 10 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void reload()}
            tintColor={c.accent}
          />
        }
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading || !data ? (
            <View style={{ marginTop: 16 }}>
              <ListSkeleton rows={6} height={72} />
            </View>
          ) : (
            <Empty
              icon="file-tray-outline"
              title={search ? t("myTasks.empty.search.title") : t("myTasks.empty.all.title")}
              subtitle={search ? t("myTasks.empty.search.desc") : t("myTasks.empty.all.desc")}
              action={
                !search && canCreate ? (
                  <Button title={t("myTasks.empty.create")} icon="add" onPress={goBoard} />
                ) : undefined
              }
            />
          )
        }
        ListFooterComponent={
          data && data.length === 200 ? (
            <Txt size={12} muted align="center" style={{ marginTop: 16 }}>
              {t("myTasks.truncationNotice")}
            </Txt>
          ) : undefined
        }
        renderItem={({ item }) => {
          if (item.kind === "head")
            return (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 }}>
                {item.key === "overdue" ? (
                  <Ionicons name="alert-circle" size={14} color={c.red} />
                ) : null}
                {item.key === "today" ? (
                  <Ionicons name="calendar" size={14} color={c.accent} />
                ) : null}
                <Txt size={12} weight="800" tracking={0.05} upper color={c.secondary}>
                  {t(`myTasks.group.${item.key}` as TranslationKey)}
                </Txt>
                <View
                  style={{
                    backgroundColor: c.app,
                    borderColor: c.border,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingHorizontal: 8,
                    paddingVertical: 1,
                  }}
                >
                  <Txt size={10} weight="700">
                    {item.count}
                  </Txt>
                </View>
              </View>
            );
          const task = item.task;
          const done = task.status === "COMPLETED";
          const over = isOverdue(task.dueDate, task.status);
          return (
            <Pressable
              onPress={() => nav.navigate("TaskDetail", { id: task.id })}
              accessibilityRole="button"
            >
              <Card style={{ padding: 14 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {done ? (
                    <Ionicons name="checkmark-circle" size={22} color={c.emerald} />
                  ) : (
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        borderWidth: 2,
                        borderColor: c.border,
                      }}
                    />
                  )}
                  <View style={{ flex: 1, gap: 6 }}>
                    <Txt
                      size={14}
                      weight="700"
                      muted={done}
                      numberOfLines={2}
                      style={done ? { textDecorationLine: "line-through" } : undefined}
                    >
                      {task.title}
                    </Txt>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <Txt size={10} weight="700" color={c.secondary}>
                        {task.code}
                      </Txt>
                      <StatusBadge status={task.status} />
                      {task.dueDate ? (
                        <Txt size={12} weight="700" color={over ? c.red : c.secondary}>
                          {formatDate(task.dueDate)}
                        </Txt>
                      ) : null}
                    </View>
                  </View>
                  <Chevron />
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
