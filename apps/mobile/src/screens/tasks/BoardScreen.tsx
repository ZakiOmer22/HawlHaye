import React, { useCallback, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../../api/endpoints";
import { emptyColumns, emptyTotals, loadBoard, type NormalizedBoard } from "../../api/tasks";
import { STATUSES, type Category, type Office, type Task, type TaskStatus } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import {
  PoweredBy,
  Banner,
  Button,
  Card,
  Chip,
  Empty,
  ErrorState,
  Modal,
  Screen,
  Skeleton,
  Txt,
} from "../../components/ui";
import {
  AssignTaskModal,
  TaskCard,
  CreateTaskModal,
  ReasonModal,
  SelectField,
  STATUS_KEY,
  StatusBadge,
} from "../../components/TaskUI";
import { ApiError } from "../../api/client";
import { formatDate } from "../../lib/format";
import { useLoad } from "../../lib/useLoad";
import { usePrefs } from "../../prefs";
import { alpha, statusStyle } from "../../theme";
import type { TranslationKey } from "../../i18n";
import {
  Chevron,
  SearchBar,
  SquareBtn,
  canCreateTasks,
  useDebounced,
  useErrText,
  useNav,
} from "./common";

type DateFilter = "ALL" | "OVERDUE" | "TODAY" | "THIS_WEEK" | "NEXT_TWO_WEEKS" | "THIS_MONTH";
type ViewMode = "board" | "list" | "calendar";

const DATE_FILTERS: DateFilter[] = [
  "ALL",
  "OVERDUE",
  "TODAY",
  "THIS_WEEK",
  "NEXT_TWO_WEEKS",
  "THIS_MONTH",
];
const DATE_FILTER_KEY: Record<DateFilter, TranslationKey> = {
  ALL: "board.filter.anyDate",
  OVERDUE: "board.filter.overdue",
  TODAY: "board.filter.today",
  THIS_WEEK: "board.filter.thisWeek",
  NEXT_TWO_WEEKS: "board.filter.nextTwoWeeks",
  THIS_MONTH: "board.filter.thisMonth",
};
const DAY_KEYS: TranslationKey[] = [
  "board.day.sun",
  "board.day.mon",
  "board.day.tue",
  "board.day.wed",
  "board.day.thu",
  "board.day.fri",
  "board.day.sat",
];

interface PendingMove {
  taskId: string;
  from: TaskStatus;
  to: TaskStatus;
}

function applyDateFilter(b: NormalizedBoard, filter: DateFilter): NormalizedBoard {
  if (!["TODAY", "THIS_WEEK", "NEXT_TWO_WEEKS", "THIS_MONTH"].includes(filter)) return b;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).getTime();
  const keep = (task: Task) => {
    if (!task.dueDate) return false;
    const due = new Date(task.dueDate).getTime();
    if (filter === "TODAY") return due >= start && due < start + day;
    if (filter === "THIS_WEEK") return due >= start && due < start + 7 * day;
    if (filter === "NEXT_TWO_WEEKS") return due >= start && due < start + 14 * day;
    return due >= start && due <= endOfMonth;
  };
  const tasks = emptyColumns();
  const totals = emptyTotals();
  for (const s of STATUSES) {
    tasks[s] = b.tasks[s].filter(keep);
    totals[s] = tasks[s].length;
  }
  return { tasks, totals };
}

export function BoardScreen() {
  const { t, palette: c, isRtl } = usePrefs();
  const { user } = useAuth();
  const nav = useNav();
  const errText = useErrText();
  const { width } = useWindowDimensions();

  const [viewMode, setViewMode] = useState<ViewMode>("board");
  const [activeStatus, setActiveStatus] = useState<TaskStatus | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const filterSearch = useDebounced(searchInput.trim(), 400);
  const [filterMine, setFilterMine] = useState(false);
  const [filterCategory, setFilterCategory] = useState<string | null>(null);
  const [filterDate, setFilterDate] = useState<DateFilter>("ALL");
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<number | null>(new Date().getDate());

  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [assignTask, setAssignTask] = useState<Task | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [errorModal, setErrorModal] = useState<{ title: string; description: string } | null>(null);

  const board = useLoad<NormalizedBoard>(
    async () =>
      applyDateFilter(
        await loadBoard({
          mine: filterMine,
          q: filterSearch,
          categoryId: filterCategory,
          overdue: filterDate === "OVERDUE",
        }),
        filterDate,
      ),
    [filterMine, filterSearch, filterCategory, filterDate],
  );
  const refData = useLoad<{ offices: Office[]; categories: Category[] }>(
    async () => {
      const [offices, categories] = await Promise.all([
        Api.offices().catch(() => [] as Office[]),
        Api.categories().catch(() => [] as Category[]),
      ]);
      return { offices, categories };
    },
    [],
    false,
  );
  const categories = refData.data?.categories ?? [];
  const offices = refData.data?.offices ?? [];
  const { data, error, loading, refreshing, reload, silentReload, setData } = board;

  // Web also filters the loaded columns by title / code / description.
  const display = useMemo(() => {
    if (!data) return null;
    if (!filterSearch) return data.tasks;
    const q = filterSearch.toLowerCase();
    const out = emptyColumns();
    for (const s of STATUSES)
      out[s] = data.tasks[s].filter(
        (x) =>
          x.title.toLowerCase().includes(q) ||
          x.code.toLowerCase().includes(q) ||
          (x.description ?? "").toLowerCase().includes(q),
      );
    return out;
  }, [data, filterSearch]);
  const shownStatus: TaskStatus =
    activeStatus ??
    (display ? (STATUSES.find((st) => display[st].length > 0) ?? STATUSES[0]!) : STATUSES[0]!);
  const allTasks = useMemo(() => (display ? STATUSES.flatMap((s) => display[s]) : []), [display]);
  const totalCount = allTasks.length;
  const anyFilterActive =
    filterMine || filterCategory !== null || filterDate !== "ALL" || filterSearch !== "";
  const canCreate = user ? canCreateTasks(user.role) : false;

  const clearFilters = () => {
    setFilterMine(false);
    setFilterCategory(null);
    setFilterDate("ALL");
    setSearchInput("");
  };

  const execute = useCallback(
    async (taskId: string, from: TaskStatus, to: TaskStatus, reason?: string) => {
      setSubmitting(true);
      try {
        await Api.transition(taskId, to, reason);
        setPendingMove(null);
        void silentReload();
      } catch (e) {
        if (
          e instanceof ApiError &&
          (e.code === "missing_owner" || e.code === "missing_due_date")
        ) {
          const tk =
            data?.tasks[from].find((x) => x.id === taskId) ??
            data?.tasks[to].find((x) => x.id === taskId);
          if (tk) {
            setAssignTask(tk);
            void silentReload();
            setPendingMove(null);
            return;
          }
        }
        setErrorModal({
          title: "Action Failed",
          description: errText(e, "Could not move task."),
        });
        void silentReload();
        setPendingMove(null);
      } finally {
        setSubmitting(false);
      }
    },
    [data, silentReload, errText],
  );

  const handleMove = useCallback(
    (taskId: string, to: TaskStatus) => {
      if (!data) return;
      const from = STATUSES.find((s) => data.tasks[s].some((x) => x.id === taskId));
      if (!from || from === to) return;
      const tk = data.tasks[from].find((x) => x.id === taskId);
      if (to === "ASSIGNED" && tk && (!tk.ownerId || !tk.dueDate)) {
        setAssignTask(tk);
        return;
      }
      if (to === "BLOCKED" || (from === "REVIEW" && to === "IN_PROGRESS")) {
        setPendingMove({ taskId, from, to });
        return;
      }
      if (tk) {
        setData({
          totals: data.totals,
          tasks: {
            ...data.tasks,
            [from]: data.tasks[from].filter((x) => x.id !== taskId),
            [to]: [{ ...tk, status: to }, ...data.tasks[to]],
          },
        });
      }
      void execute(taskId, from, to);
    },
    [data, setData, execute],
  );

  const cancelMove = () => {
    if (pendingMove) void silentReload();
    setPendingMove(null);
  };

  const openTask = (id: string) => nav.navigate("TaskDetail", { id });

  // ── calendar ────────────────────────────────────────────
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const monthName = calendarDate.toLocaleString("default", { month: "long" });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthTasks = useMemo(
    () =>
      allTasks.filter((x) => {
        if (!x.dueDate) return false;
        const d = new Date(x.dueDate);
        return d.getFullYear() === year && d.getMonth() === month;
      }),
    [allTasks, year, month],
  );
  const byDay = useMemo(() => {
    const m = new Map<number, Task[]>();
    for (const x of monthTasks) {
      const d = new Date(x.dueDate as string).getDate();
      m.set(d, [...(m.get(d) ?? []), x]);
    }
    return m;
  }, [monthTasks]);
  const today = new Date();
  const cellW = Math.floor((width - 32 - 2) / 7);

  const taskCountLabel =
    totalCount === 1
      ? t("board.taskCountOne", { count: totalCount })
      : t("board.taskCount", { count: totalCount });

  const header = (
    <View>
      <View style={{ marginBottom: 16, gap: 12 }}>
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Txt size={28} weight="800">
              {t("board.title")}
            </Txt>
            {data ? (
              <View
                style={{
                  backgroundColor: c.panel,
                  borderColor: c.border,
                  borderWidth: 1,
                  borderRadius: 999,
                  paddingHorizontal: 10,
                  paddingVertical: 2,
                }}
              >
                <Txt size={12} weight="700" muted>
                  {taskCountLabel}
                </Txt>
              </View>
            ) : null}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                backgroundColor: alpha("#10B981", 0.1),
                borderColor: alpha("#10B981", 0.2),
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 2,
              }}
            >
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.emerald }} />
              <Txt size={10} weight="700" tracking={0.05} upper color={c.emerald}>
                Live
              </Txt>
            </View>
          </View>
          <Txt size={14} muted style={{ marginTop: 6 }}>
            {t("board.subtitle")}
          </Txt>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.panel,
              padding: 4,
            }}
          >
            {(
              [
                ["board", "grid-outline", "board.view.board"],
                ["list", "list-outline", "board.view.list"],
                ["calendar", "calendar-outline", "board.view.calendar"],
              ] as const
            ).map(([mode, icon, key]) => {
              const on = viewMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setViewMode(mode)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{
                    flex: 1,
                    height: 36,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    borderRadius: 8,
                    backgroundColor: on ? c.app : "transparent",
                  }}
                >
                  <Ionicons name={icon} size={14} color={on ? c.primary : c.muted} />
                  <Txt size={12} weight="700" color={on ? c.primary : c.muted} numberOfLines={1}>
                    {t(key)}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
          <SquareBtn
            icon="refresh"
            label={t("common.refresh")}
            onPress={() => void reload()}
            busy={refreshing}
          />
        </View>
        {canCreate ? (
          <Button title={t("board.newTask")} icon="add" onPress={() => setCreateOpen(true)} />
        ) : null}
      </View>

      <View style={{ gap: 12, marginBottom: 16 }}>
        <SearchBar
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={t("board.searchPlaceholder")}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <SelectField<DateFilter>
              compact
              value={filterDate}
              onChange={setFilterDate}
              options={DATE_FILTERS.map((d) => ({ value: d, label: t(DATE_FILTER_KEY[d]) }))}
            />
            <Chip
              label={t("board.filter.mine")}
              active={filterMine}
              onPress={() => setFilterMine(!filterMine)}
            />
            {anyFilterActive ? (
              <Pressable
                onPress={clearFilters}
                accessibilityRole="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 8,
                  height: 32,
                }}
              >
                <Ionicons name="close" size={14} color={c.muted} />
                <Txt size={12} weight="700" muted>
                  {t("board.filter.clear")}
                </Txt>
              </Pressable>
            ) : null}
            {categories.length > 0 ? (
              <View
                style={{ width: 1, height: 20, backgroundColor: c.border, marginHorizontal: 4 }}
              />
            ) : null}
            {categories.map((cat) => (
              <Chip
                key={cat.id}
                label={cat.name}
                dot={cat.color || "#64748B"}
                active={filterCategory === cat.id}
                onPress={() => setFilterCategory(filterCategory === cat.id ? null : cat.id)}
              />
            ))}
          </View>
        </ScrollView>
      </View>

      {!data ? null : totalCount === 0 ? (
        <Empty
          icon="layers-outline"
          title={t("board.empty.title")}
          subtitle={
            anyFilterActive
              ? t("board.empty.withFilters")
              : user?.role === "LAB_TECHNICIAN"
                ? "No tasks on the board. Check 'My Tasks' for your assigned work."
                : t("board.empty.noTasks")
          }
          action={
            anyFilterActive ? (
              <Button
                title={t("board.empty.clearFilters")}
                variant="secondary"
                onPress={clearFilters}
              />
            ) : canCreate ? (
              <Button title={t("board.empty.createFirst")} onPress={() => setCreateOpen(true)} />
            ) : undefined
          }
        />
      ) : viewMode === "board" && display ? (
        <View style={{ gap: 14 }}>
          {/* Mobile kanban: one status at a time (tabs with counts), full-width cards, no clipped columns. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ flexDirection: "row", gap: 8 }}>
              {STATUSES.map((st) => (
                <Chip
                  key={st}
                  label={`${t(STATUS_KEY[st])}  ${display[st].length}`}
                  dot={statusStyle(st, c).dot}
                  active={shownStatus === st}
                  onPress={() => setActiveStatus(st)}
                />
              ))}
            </View>
          </ScrollView>
          {display[shownStatus].length === 0 ? (
            <View
              style={{
                height: 120,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 16,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: c.border,
              }}
            >
              <Txt size={14} weight="500" muted>
                {t("board.empty.title")}
              </Txt>
            </View>
          ) : (
            display[shownStatus].map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onOpen={() => openTask(task.id)}
                onMove={handleMove}
              />
            ))
          )}
        </View>
      ) : viewMode === "calendar" ? (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              padding: 14,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
            }}
          >
            <Txt size={17} weight="800">
              {monthName} {year}
            </Txt>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable
                onPress={() => setCalendarDate(new Date(year, month - 1, 1))}
                accessibilityLabel="Previous month"
                style={{ padding: 8, borderRadius: 8, borderWidth: 1, borderColor: c.border }}
              >
                <Ionicons
                  name={isRtl ? "chevron-forward" : "chevron-back"}
                  size={16}
                  color={c.muted}
                />
              </Pressable>
              <Pressable
                onPress={() => {
                  setCalendarDate(new Date());
                  setSelectedDay(new Date().getDate());
                }}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Txt size={12} weight="700" muted>
                  {t("board.calendar.today")}
                </Txt>
              </Pressable>
              <Pressable
                onPress={() => setCalendarDate(new Date(year, month + 1, 1))}
                accessibilityLabel="Next month"
                style={{ padding: 8, borderRadius: 8, borderWidth: 1, borderColor: c.border }}
              >
                <Ionicons
                  name={isRtl ? "chevron-back" : "chevron-forward"}
                  size={16}
                  color={c.muted}
                />
              </Pressable>
            </View>
          </View>
          {monthTasks.length === 0 ? (
            <View style={{ padding: 32, alignItems: "center", gap: 6 }}>
              <Ionicons name="calendar-outline" size={40} color={c.muted} />
              <Txt size={16} weight="700">
                {t("board.calendar.noTasks")}
              </Txt>
              <Txt size={13} muted align="center">
                {t("board.calendar.noTasksHint", { month: monthName, year })}
              </Txt>
            </View>
          ) : (
            <View>
              <View style={{ flexDirection: "row" }}>
                {DAY_KEYS.map((k) => (
                  <View key={k} style={{ width: cellW, paddingVertical: 8, alignItems: "center" }}>
                    <Txt size={10} weight="700" tracking={0.05} upper muted>
                      {t(k)}
                    </Txt>
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {Array.from({ length: firstDay }).map((_, i) => (
                  <View
                    key={`e${i}`}
                    style={{ width: cellW, height: 64, opacity: 0.4, backgroundColor: c.appSoft }}
                  />
                ))}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const list = byDay.get(day) ?? [];
                  const isToday =
                    day === today.getDate() &&
                    month === today.getMonth() &&
                    year === today.getFullYear();
                  const sel = selectedDay === day;
                  return (
                    <Pressable
                      key={day}
                      onPress={() => setSelectedDay(day)}
                      style={{
                        width: cellW,
                        height: 64,
                        padding: 4,
                        borderTopWidth: 1,
                        borderColor: c.border,
                        backgroundColor: sel ? alpha(c.accent, 0.08) : "transparent",
                        gap: 3,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <View
                          style={{
                            minWidth: 20,
                            height: 20,
                            borderRadius: 10,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: isToday ? c.accent : "transparent",
                          }}
                        >
                          <Txt size={11} weight="700" color={isToday ? c.accentText : c.muted}>
                            {day}
                          </Txt>
                        </View>
                        {list.length > 0 ? (
                          <Txt size={9} weight="700" muted>
                            {list.length}
                          </Txt>
                        ) : null}
                      </View>
                      {list.slice(0, 2).map((x) => (
                        <View
                          key={x.id}
                          style={{
                            height: 4,
                            borderRadius: 2,
                            backgroundColor: statusStyle(x.status, c).dot,
                          }}
                        />
                      ))}
                    </Pressable>
                  );
                })}
              </View>
              {selectedDay && byDay.get(selectedDay)?.length ? (
                <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border }}>
                  <Txt size={12} weight="800" tracking={0.05} upper muted>
                    {formatDate(new Date(year, month, selectedDay))}
                  </Txt>
                  {(byDay.get(selectedDay) ?? []).map((x) => {
                    const s = statusStyle(x.status, c);
                    return (
                      <Pressable
                        key={x.id}
                        onPress={() => openTask(x.id)}
                        style={{
                          borderStartWidth: 3,
                          borderStartColor: s.text,
                          backgroundColor: s.bg,
                          borderRadius: 6,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                        }}
                      >
                        <Txt size={13} weight="700" color={s.text} numberOfLines={2}>
                          {x.title}
                        </Txt>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          )}
        </Card>
      ) : null}
    </View>
  );

  if (error && !data)
    return (
      <Screen pad={false}>
        <ErrorState
          title={t("board.loadError")}
          message={error}
          onRetry={() => void reload()}
          retryLabel={t("board.retry")}
        />
      </Screen>
    );

  return (
    <Screen pad={false}>
      {!data || loading ? (
        !data ? (
          <View style={{ padding: 16, gap: 12 }}>
            <Skeleton style={{ height: 32, width: 180 }} />
            <Skeleton style={{ height: 44 }} />
            <Skeleton style={{ height: 44 }} />
            <ScrollView horizontal scrollEnabled={false}>
              <View style={{ flexDirection: "row", gap: 16 }}>
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} style={{ width: 280, height: 320, borderRadius: 16 }} />
                ))}
              </View>
            </ScrollView>
          </View>
        ) : null
      ) : null}
      {data ? (
        <FlatList
          data={viewMode === "list" && totalCount > 0 ? allTasks : []}
          keyExtractor={(x) => x.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 10 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void reload()}
              tintColor={c.accent}
            />
          }
          ListFooterComponent={<PoweredBy />}
          ListHeaderComponent={
            <View>
              {error ? (
                <Banner tone="danger">
                  <Txt size={13}>{error}</Txt>
                </Banner>
              ) : null}
              {header}
            </View>
          }
          renderItem={({ item: task }) => {
            const over =
              !!task.dueDate && task.status !== "COMPLETED" && new Date(task.dueDate) < new Date();
            return (
              <Pressable onPress={() => openTask(task.id)} accessibilityRole="button">
                <Card style={{ padding: 14, gap: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Txt size={14} weight="700" numberOfLines={2}>
                        {task.title}
                      </Txt>
                      <Txt size={12} muted style={{ marginTop: 2 }}>
                        {task.code}
                      </Txt>
                    </View>
                    <Chevron />
                  </View>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
                  >
                    <StatusBadge status={task.status} />
                    <Txt size={12} muted>
                      {task.category?.name || "—"}
                    </Txt>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Txt size={12} weight="700" color={over ? c.red : c.muted}>
                      {t("board.table.dueDate")}:{" "}
                      {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : "—"}
                    </Txt>
                    <Txt size={12} weight="500" muted numberOfLines={1} style={{ maxWidth: 150 }}>
                      {task.owner?.fullName || t("board.table.unassigned")}
                    </Txt>
                  </View>
                </Card>
              </Pressable>
            );
          }}
        />
      ) : null}

      <CreateTaskModal
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onSuccess={() => void silentReload()}
        categories={categories}
        offices={offices}
      />
      <ReasonModal
        visible={!!pendingMove}
        title={
          pendingMove?.to === "BLOCKED" ? t("board.modal.blockTitle") : t("board.modal.returnTitle")
        }
        description={
          pendingMove?.to === "BLOCKED" ? t("board.modal.blockDesc") : t("board.modal.returnDesc")
        }
        placeholder={t("board.modal.reasonPlaceholder")}
        minLength={3}
        busy={submitting}
        onClose={cancelMove}
        onSubmit={(reason) => {
          if (pendingMove)
            void execute(pendingMove.taskId, pendingMove.from, pendingMove.to, reason);
        }}
      />
      <AssignTaskModal
        visible={!!assignTask}
        task={assignTask}
        onClose={() => setAssignTask(null)}
        onSuccess={() => {
          setAssignTask(null);
          void silentReload();
        }}
      />
      <Modal
        visible={!!errorModal}
        onClose={() => setErrorModal(null)}
        title={errorModal?.title || "Error"}
        description={errorModal?.description}
      >
        <View style={{ alignItems: "center", paddingVertical: 8, gap: 16 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: alpha("#EF4444", 0.1),
            }}
          >
            <Ionicons name="warning-outline" size={32} color={c.red} />
          </View>
          <Txt size={14} color={c.secondary} align="center">
            {errorModal?.description}
          </Txt>
          <Button
            title={t("common.close") || "Understood"}
            variant="dangerSolid"
            onPress={() => setErrorModal(null)}
            style={{ alignSelf: "stretch" }}
          />
        </View>
      </Modal>
    </Screen>
  );
}
