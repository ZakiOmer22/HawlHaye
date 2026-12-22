import React, { useMemo } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { loadBoard } from "../../api/tasks";
import { STATUSES, type Task, type TaskStatus } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, ErrorState, Screen, Skeleton, Txt } from "../../components/ui";
import { STATUS_KEY } from "../../components/TaskUI";
import { useLoad } from "../../lib/useLoad";
import { isOverdue } from "../../lib/format";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import type { TranslationKey } from "../../i18n";
import type { MainStackParams } from "../../navigation/types";
import { Chevron, SquareBtn, useNav } from "./common";

const ROLE_KEY: Record<string, TranslationKey> = {
  DEAN: "role.dean",
  DEPUTY: "role.deputy",
  FACULTY_COORDINATOR: "role.facultyCoordinator",
  LABS_COORDINATOR: "role.labsCoordinator",
  ADMINISTRATOR: "role.administrator",
  LAB_TECHNICIAN: "role.labTechnician",
  OFFICE_ADMIN: "role.officeAdmin",
};

const LEADERSHIP = new Set([
  "DEAN",
  "DEPUTY",
  "ADMINISTRATOR",
  "FACULTY_COORDINATOR",
  "LABS_COORDINATOR",
]);

function greetingKey(): TranslationKey {
  const h = new Date().getHours();
  if (h < 5) return "dashboard.greeting.night";
  if (h < 12) return "dashboard.greeting.morning";
  if (h < 17) return "dashboard.greeting.afternoon";
  if (h < 21) return "dashboard.greeting.evening";
  return "dashboard.greeting.night";
}

const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const rank = (p: string) => PRIORITY_RANK[p] ?? 4;

function statusColor(s: TaskStatus, c: ReturnType<typeof usePrefs>["palette"]): string {
  switch (s) {
    case "UNASSIGNED":
      return "#94A3B8";
    case "ASSIGNED":
      return c.blue;
    case "IN_PROGRESS":
      return c.accent;
    case "BLOCKED":
      return c.red;
    case "REVIEW":
      return c.violet;
    default:
      return c.emerald;
  }
}

type Target = keyof MainStackParams;

export function DashboardScreen() {
  const { t, palette: c } = usePrefs();
  const { user } = useAuth();
  const nav = useNav();
  const { data, error, loading, refreshing, reload } = useLoad(() => loadBoard(), []);

  const allTasks = useMemo<Task[]>(() => {
    if (!data) return [];
    return STATUSES.flatMap((s) => data.tasks[s]);
  }, [data]);

  const statusCounts = useMemo(() => {
    const counts: Record<TaskStatus, number> = {
      UNASSIGNED: 0,
      ASSIGNED: 0,
      IN_PROGRESS: 0,
      BLOCKED: 0,
      REVIEW: 0,
      COMPLETED: 0,
    };
    for (const task of allTasks) counts[task.status] += 1;
    return counts;
  }, [allTasks]);

  const stats = useMemo(() => {
    const now = Date.now();
    const weekAhead = now + 7 * 24 * 3600 * 1000;
    let dueThisWeek = 0;
    let overdue = 0;
    let blocked = 0;
    let inReview = 0;
    let completed = 0;
    for (const task of allTasks) {
      const due = task.dueDate ? new Date(task.dueDate).getTime() : null;
      if (task.status === "COMPLETED") {
        completed++;
        continue;
      }
      if (task.status === "BLOCKED") blocked++;
      if (task.status === "REVIEW") inReview++;
      if (due !== null) {
        if (due < now) overdue++;
        else if (due <= weekAhead) dueThisWeek++;
      }
    }
    return { dueThisWeek, overdue, blocked, inReview, completed };
  }, [allTasks]);

  const myQueue = useMemo(() => {
    if (!user) return [];
    return allTasks
      .filter(
        (x) => x.status !== "COMPLETED" && (x.ownerId === user.id || x.createdById === user.id),
      )
      .sort((a, b) => {
        const ao = isOverdue(a.dueDate, a.status);
        const bo = isOverdue(b.dueDate, b.status);
        if (ao !== bo) return ao ? -1 : 1;
        const ad = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const bd = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        if (ad !== bd) return ad - bd;
        return rank(a.priority) - rank(b.priority);
      })
      .slice(0, 5);
  }, [allTasks, user]);

  const urgent = useMemo(
    () =>
      allTasks
        .filter(
          (x) =>
            x.status !== "COMPLETED" && (x.status === "BLOCKED" || isOverdue(x.dueDate, x.status)),
        )
        .sort((a, b) => {
          if (a.status === "BLOCKED" && b.status !== "BLOCKED") return -1;
          if (b.status === "BLOCKED" && a.status !== "BLOCKED") return 1;
          return new Date(a.dueDate || 0).getTime() - new Date(b.dueDate || 0).getTime();
        })
        .slice(0, 5),
    [allTasks],
  );

  const upcoming = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const days: { key: string; label: string; date: Date; tasks: Task[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const ds = new Date(start);
      ds.setDate(ds.getDate() + i);
      const de = new Date(ds);
      de.setDate(de.getDate() + 1);
      const list = allTasks
        .filter((x) => {
          if (!x.dueDate || x.status === "COMPLETED") return false;
          const due = new Date(x.dueDate).getTime();
          return due >= ds.getTime() && due < de.getTime();
        })
        .sort((a, b) => rank(a.priority) - rank(b.priority));
      if (list.length > 0) {
        const label =
          i === 0
            ? t("dashboard.upcoming.today")
            : i === 1
              ? t("dashboard.upcoming.tomorrow")
              : ds.toLocaleDateString(undefined, { weekday: "long" });
        days.push({ key: ds.toISOString().slice(0, 10), label, date: ds, tasks: list });
      }
    }
    return days;
  }, [allTasks, t]);

  const teamWorkload = useMemo(() => {
    const map = new Map<string, { name: string; count: number; overdue: number }>();
    for (const task of allTasks) {
      if (task.status === "COMPLETED") continue;
      const key = task.ownerId ?? "__unassigned__";
      const name = task.owner?.fullName ?? t("status.unassigned");
      const cur = map.get(key) ?? { name, count: 0, overdue: 0 };
      cur.count++;
      if (isOverdue(task.dueDate, task.status)) cur.overdue++;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [allTasks, t]);

  const go = (name: Target) => () => nav.navigate(name as never);
  const goTask = (id: string) => nav.navigate("TaskDetail", { id });

  if (error && !data)
    return (
      <Screen pad={false}>
        <ErrorState
          title={t("dashboard.loadError")}
          message={error}
          onRetry={() => void reload()}
          retryLabel={t("common.retry")}
        />
      </Screen>
    );

  if (loading || !data || !user)
    return (
      <Screen scroll>
        <View style={{ gap: 12 }} accessibilityLabel={t("common.loading")}>
          <Skeleton style={{ height: 120, borderRadius: 16 }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton
                key={i}
                style={{ height: 96, borderRadius: 16, width: "48%", flexGrow: 1 }}
              />
            ))}
          </View>
          <Skeleton style={{ height: 240, borderRadius: 16 }} />
        </View>
      </Screen>
    );

  const isLeader = LEADERSHIP.has(user.role);
  const showTeam = isLeader && teamWorkload.length > 1;
  const maxCount = Math.max(...Object.values(statusCounts), 1);
  const totalCount = Object.values(statusCounts).reduce((a, b) => a + b, 0);
  const firstName = user.fullName.split(" ")[0];
  const roleLabel = t(ROLE_KEY[user.role] ?? "role.administrator");
  const summary =
    totalCount === 0
      ? t("dashboard.summary.noTasks")
      : stats.overdue > 0
        ? t("dashboard.summary.withOverdue", { count: totalCount, overdue: stats.overdue })
        : t("dashboard.summary.clear", { count: totalCount });

  const metrics: {
    label: string;
    value: number;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    to: Target;
  }[] = [
    {
      label: t("dashboard.stat.dueThisWeek"),
      value: stats.dueThisWeek,
      icon: "calendar-outline",
      color: c.amber,
      to: "MyTasks",
    },
    {
      label: t("dashboard.stat.overdue"),
      value: stats.overdue,
      icon: "warning-outline",
      color: c.red,
      to: "MyTasks",
    },
    {
      label: t("dashboard.stat.blocked"),
      value: stats.blocked,
      icon: "ban-outline",
      color: "#F43F5E",
      to: "Board",
    },
    {
      label: t("dashboard.stat.inReview"),
      value: stats.inReview,
      icon: "time-outline",
      color: c.violet,
      to: "Review",
    },
    {
      label: t("dashboard.stat.completed"),
      value: stats.completed,
      icon: "checkmark-circle-outline",
      color: c.emerald,
      to: "Board",
    },
  ];

  const quick: { label: string; icon: keyof typeof Ionicons.glyphMap; to: Target }[] = [
    { label: t("dashboard.actions.board"), icon: "grid-outline", to: "Board" },
    { label: t("dashboard.actions.myTasks"), icon: "checkbox-outline", to: "MyTasks" },
    { label: t("dashboard.actions.review"), icon: "time-outline", to: "Review" },
  ];
  if (isLeader)
    quick.push({
      label: t("dashboard.actions.reports"),
      icon: "bar-chart-outline",
      to: "Analytics",
    });

  const SectionHead = ({
    icon,
    color,
    title,
    right,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    color?: string;
    title: string;
    right?: React.ReactNode;
  }) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 16,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
        <Ionicons name={icon} size={18} color={color ?? c.accent} />
        <Txt size={16} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
          {title}
        </Txt>
      </View>
      {right}
    </View>
  );

  const LinkBtn = ({ label, to }: { label: string; to: Target }) => (
    <Pressable
      onPress={go(to)}
      accessibilityRole="link"
      hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
    >
      <Txt size={12} weight="700" color={c.accent}>
        {label}
      </Txt>
      <Chevron size={14} />
    </Pressable>
  );

  const Dot = ({ color, size = 8 }: { color: string; size?: number }) => (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
  );

  const AllClear = ({
    icon,
    color,
    title,
    subtitle,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    title: string;
    subtitle: string;
  }) => (
    <View style={{ alignItems: "center", paddingVertical: 24 }}>
      <Ionicons name={icon} size={32} color={color} style={{ marginBottom: 12 }} />
      <Txt size={14} weight="700">
        {title}
      </Txt>
      <Txt size={12} muted align="center">
        {subtitle}
      </Txt>
    </View>
  );

  return (
    <Screen pad={false}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 16 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void reload()}
            tintColor={c.accent}
          />
        }
      >
        {/* Greeting header */}
        <Card style={{ padding: 20, backgroundColor: c.panel }}>
          <Txt size={11} weight="800" tracking={0.22} upper color={c.accent} numberOfLines={1}>
            {t("dashboard.overviewAs", { role: roleLabel })}
          </Txt>
          <Txt size={26} weight="800" style={{ marginTop: 4 }}>
            {t(greetingKey())}, {firstName}
          </Txt>
          <Txt size={13} color={c.secondary} style={{ marginTop: 6 }}>
            {summary}
          </Txt>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 }}>
            <Button
              title={t("dashboard.newTask")}
              icon="add"
              onPress={go("Board")}
              style={{ flex: 1 }}
            />
            <SquareBtn
              icon="refresh"
              label={t("dashboard.refresh")}
              onPress={() => void reload()}
              busy={refreshing}
            />
          </View>
        </Card>

        {/* Key metrics */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {metrics.map((m, i) => (
            <Pressable
              key={m.label}
              onPress={go(m.to)}
              accessibilityRole="button"
              style={{ width: "48%", flexGrow: i === metrics.length - 1 ? 1 : 0 }}
            >
              <View
                style={{
                  padding: 14,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: alpha(m.color, 0.25),
                  backgroundColor: c.panel,
                  minHeight: 96,
                  justifyContent: "space-between",
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 4,
                  }}
                >
                  <Txt
                    size={10}
                    weight="800"
                    tracking={0.08}
                    upper
                    color={m.color}
                    numberOfLines={2}
                    style={{ flex: 1 }}
                  >
                    {m.label}
                  </Txt>
                  <View style={{ padding: 6, borderRadius: 8, backgroundColor: c.app }}>
                    <Ionicons name={m.icon} size={16} color={m.color} />
                  </View>
                </View>
                <Txt size={30} weight="800">
                  {m.value}
                </Txt>
              </View>
            </Pressable>
          ))}
        </View>

        {/* My queue */}
        <Card style={{ padding: 20 }}>
          <SectionHead
            icon="list-outline"
            title={t("dashboard.queue.title")}
            right={<LinkBtn label={t("dashboard.queue.viewAll")} to="MyTasks" />}
          />
          {myQueue.length === 0 ? (
            <AllClear
              icon="checkmark-circle"
              color={c.emerald}
              title={t("dashboard.queue.empty.title")}
              subtitle={t("dashboard.queue.empty.subtitle")}
            />
          ) : (
            <View style={{ gap: 8 }}>
              {myQueue.map((task) => {
                const over = isOverdue(task.dueDate, task.status);
                return (
                  <Pressable
                    key={task.id}
                    onPress={() => goTask(task.id)}
                    accessibilityRole="button"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      minHeight: 56,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.app,
                    }}
                  >
                    <Dot color={statusColor(task.status, c)} />
                    <View style={{ flex: 1 }}>
                      <Txt size={14} weight="700" numberOfLines={1}>
                        {task.title}
                      </Txt>
                      <Txt size={11} weight="700" muted numberOfLines={1} style={{ marginTop: 2 }}>
                        {task.code} • {t(STATUS_KEY[task.status])}
                      </Txt>
                    </View>
                    <Txt size={11} weight="700" color={over ? c.red : c.muted}>
                      {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : "—"}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        {/* Quick actions */}
        <Card style={{ padding: 20 }}>
          <SectionHead icon="apps-outline" title={t("dashboard.actions.title")} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {quick.map((q) => (
              <Pressable
                key={q.label}
                onPress={go(q.to)}
                accessibilityRole="button"
                style={{
                  width: "48%",
                  flexGrow: 1,
                  minHeight: 76,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  padding: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                }}
              >
                <Ionicons name={q.icon} size={20} color={c.secondary} />
                <Txt size={12} weight="700" color={c.secondary} align="center">
                  {q.label}
                </Txt>
              </Pressable>
            ))}
          </View>
        </Card>

        {/* Workload distribution */}
        <Card style={{ padding: 20 }}>
          <SectionHead
            icon="trending-up-outline"
            title={t("dashboard.workload.title")}
            right={
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                }}
              >
                <Txt size={11} weight="700" color={c.secondary}>
                  {t("dashboard.workload.total", { count: totalCount })}
                </Txt>
              </View>
            }
          />
          <View style={{ gap: 16 }}>
            {STATUSES.map((s) => {
              const count = statusCounts[s];
              const pct = totalCount > 0 ? (count / maxCount) * 100 : 0;
              return (
                <View key={s}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      marginBottom: 6,
                    }}
                  >
                    <Txt size={13} weight="700" numberOfLines={1} style={{ flex: 1 }}>
                      {t(STATUS_KEY[s])}
                    </Txt>
                    <Txt size={12} weight="700" color={c.secondary}>
                      {count}
                    </Txt>
                  </View>
                  <View
                    style={{
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: c.app,
                      borderWidth: 1,
                      borderColor: c.border,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        height: "100%",
                        width: `${pct}%`,
                        borderRadius: 5,
                        backgroundColor: statusColor(s, c),
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </Card>

        {/* Needs attention */}
        <Card style={{ padding: 20 }}>
          <SectionHead
            icon="warning-outline"
            color={c.red}
            title={t("dashboard.attention.title")}
            right={<LinkBtn label={t("dashboard.attention.viewBoard")} to="Board" />}
          />
          {urgent.length === 0 ? (
            <AllClear
              icon="checkmark-circle"
              color={c.emerald}
              title={t("dashboard.attention.empty.title")}
              subtitle={t("dashboard.attention.empty.subtitle")}
            />
          ) : (
            <View style={{ gap: 10 }}>
              {urgent.map((task) => {
                const blocked = task.status === "BLOCKED";
                const col = blocked ? c.red : c.amber;
                return (
                  <Pressable
                    key={task.id}
                    onPress={() => goTask(task.id)}
                    accessibilityRole="button"
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 12,
                      minHeight: 56,
                      padding: 12,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.app,
                    }}
                  >
                    <View style={{ marginTop: 5 }}>
                      <Dot color={col} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Txt size={14} weight="700" numberOfLines={1}>
                        {task.title}
                      </Txt>
                      <Txt size={11} weight="700" muted style={{ marginTop: 4 }}>
                        {task.code} •{" "}
                        <Txt size={11} weight="700" color={col}>
                          {blocked
                            ? t("dashboard.attention.blocked")
                            : t("dashboard.attention.overdue")}
                        </Txt>
                      </Txt>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        {/* Upcoming this week */}
        <Card style={{ padding: 20 }}>
          <SectionHead
            icon="calendar-outline"
            title={t("dashboard.upcoming.title")}
            right={
              <Txt size={12} weight="700" color={c.secondary}>
                {t("dashboard.upcoming.dueCount", {
                  count: upcoming.reduce((a, d) => a + d.tasks.length, 0),
                })}
              </Txt>
            }
          />
          {upcoming.length === 0 ? (
            <AllClear
              icon="file-tray-outline"
              color={c.muted}
              title={t("dashboard.upcoming.empty.title")}
              subtitle={t("dashboard.upcoming.empty.subtitle")}
            />
          ) : (
            <View style={{ gap: 16 }}>
              {upcoming.map((day) => {
                const shown = day.tasks.slice(0, 2);
                const rest = day.tasks.length - shown.length;
                return (
                  <View key={day.key}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        marginBottom: 8,
                      }}
                    >
                      <Txt
                        size={11}
                        weight="800"
                        tracking={0.08}
                        upper
                        color={c.accent}
                        numberOfLines={1}
                        style={{ maxWidth: "60%" }}
                      >
                        {day.label}
                      </Txt>
                      <Txt size={10} weight="700" color={c.secondary}>
                        {day.date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </Txt>
                      <Txt
                        size={10}
                        weight="700"
                        color={c.secondary}
                        style={{ marginStart: "auto" }}
                      >
                        {day.tasks.length}
                      </Txt>
                    </View>
                    <View style={{ gap: 6 }}>
                      {shown.map((task) => (
                        <Pressable
                          key={task.id}
                          onPress={() => goTask(task.id)}
                          accessibilityRole="button"
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 10,
                            minHeight: 44,
                            paddingHorizontal: 12,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: c.border,
                            backgroundColor: c.app,
                          }}
                        >
                          <Dot color={statusColor(task.status, c)} size={6} />
                          <Txt size={13} numberOfLines={1} style={{ flex: 1 }}>
                            {task.title}
                          </Txt>
                          <Txt size={10} weight="700" color={c.secondary}>
                            {task.priority}
                          </Txt>
                        </Pressable>
                      ))}
                    </View>
                    {rest > 0 ? (
                      <Pressable
                        onPress={go("Board")}
                        accessibilityRole="link"
                        style={{ marginTop: 6, minHeight: 28, justifyContent: "center" }}
                      >
                        <Txt size={11} weight="700" color={c.accent}>
                          {t("dashboard.upcoming.more", {
                            count: rest,
                            day: day.label.toLowerCase(),
                          })}
                        </Txt>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Team workload */}
        {showTeam ? (
          <Card style={{ padding: 20 }}>
            <SectionHead icon="people-outline" title={t("dashboard.team.title")} />
            <View style={{ gap: 14 }}>
              {teamWorkload.map((m) => (
                <View key={m.name}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      marginBottom: 4,
                      gap: 8,
                    }}
                  >
                    <Txt size={13} weight="700" numberOfLines={1} style={{ flex: 1 }}>
                      {m.name}
                    </Txt>
                    <Txt size={12} weight="700" color={c.secondary}>
                      {m.count}
                      {m.overdue > 0 ? (
                        <Txt size={12} weight="700" color={c.red}>
                          {" · "}
                          {t("dashboard.team.late", { count: m.overdue })}
                        </Txt>
                      ) : null}
                    </Txt>
                  </View>
                  <View
                    style={{
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: c.app,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        height: "100%",
                        width: `${(m.count / (teamWorkload[0]?.count || 1)) * 100}%`,
                        borderRadius: 3,
                        backgroundColor:
                          m.overdue > 0 ? alpha("#EF4444", 0.7) : alpha(c.accent, 0.6),
                      }}
                    />
                  </View>
                </View>
              ))}
            </View>
            <Txt size={11} muted style={{ marginTop: 16 }}>
              {t("dashboard.team.footnote")}
            </Txt>
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
