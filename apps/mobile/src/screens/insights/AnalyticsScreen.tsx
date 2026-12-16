import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import {
  InsightsApi,
  type SummaryData,
  type SystemData,
  type UptimeData,
} from "../../api/insights";
import type { Category, Office } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { SelectField, DateField } from "../../components/TaskUI";
import { Button, Card, Chip, Empty, ErrorState, Skeleton, Txt } from "../../components/ui";
import { formatDateTime, ymdFromNow } from "../../lib/format";
import { canSeeReports } from "../../lib/workflow";
import type { MainStackParams } from "../../navigation/types";
import { usePrefs } from "../../prefs";
import { alpha, FONT, STATUS_COLOR } from "../../theme";
import { Bar, KpiCard, KpiGrid, PageHeader } from "./common";

type Tab = "tasks" | "system" | "uptime";
type RangeKey = "7" | "30" | "90" | "180" | "365" | "custom";
const RANGE_OPTIONS: RangeKey[] = ["7", "30", "90", "180", "365", "custom"];
type SortKey = "name" | "active" | "blocked" | "review" | "total";
type Focus = "all" | "blocked" | "review";

const STATUS_LABEL: Record<string, string> = {
  UNASSIGNED: "Unassigned",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  BLOCKED: "Blocked",
  REVIEW: "In Review",
  COMPLETED: "Completed",
};

function csvRows(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? "");
          return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
        })
        .join(","),
    )
    .join("\n");
}

export function AnalyticsScreen() {
  const { palette: c, t } = usePrefs();
  const { user } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<MainStackParams>>();

  const isLeader =
    user?.role === "DEAN" || user?.role === "DEPUTY" || user?.role === "ADMINISTRATOR";
  const [tab, setTab] = useState<Tab>("tasks");
  const [rangeDays, setRangeDays] = useState<RangeKey>("30");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<Focus>("all");
  const [sortKey, setSortKey] = useState<SortKey>("active");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [officeId, setOfficeId] = useState("");
  const [categoryId, setCategoryId] = useState("");

  const [offices, setOffices] = useState<Office[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [system, setSystem] = useState<SystemData | null>(null);
  const [uptime, setUptime] = useState<UptimeData | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uptimeRefreshing, setUptimeRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      Api.offices().catch(() => [] as Office[]),
      Api.categories().catch(() => [] as Category[]),
    ]).then(([o, cat]) => {
      setOffices(o);
      setCategories(cat);
    });
  }, []);

  const loadSummary = useCallback(async () => {
    const params = new URLSearchParams();
    if (rangeDays === "custom") {
      if (customFrom) params.set("from", customFrom);
      if (customTo) params.set("to", customTo);
    } else {
      params.set("from", ymdFromNow(-Number(rangeDays)));
    }
    if (officeId) params.set("officeId", officeId);
    if (categoryId) params.set("categoryId", categoryId);
    setSummary(await InsightsApi.summary(params.toString()));
  }, [rangeDays, customFrom, customTo, officeId, categoryId]);
  const loadSystem = useCallback(async () => setSystem(await InsightsApi.system()), []);
  const loadUptime = useCallback(async () => setUptime(await InsightsApi.uptime()), []);

  const loadCurrent = useCallback(async () => {
    if (tab === "tasks") await loadSummary();
    else if (tab === "system") await loadSystem();
    else await loadUptime();
  }, [tab, loadSummary, loadSystem, loadUptime]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        await loadCurrent();
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load report");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadCurrent, attempt]);

  const onPull = async () => {
    setRefreshing(true);
    try {
      await loadCurrent();
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load report");
    } finally {
      setRefreshing(false);
    }
  };

  const statusChartData = useMemo(() => {
    if (!summary) return [];
    return Object.entries(summary.byStatus)
      .map(([status, count]) => ({ status, name: STATUS_LABEL[status] ?? status, count }))
      .sort((a, b) => b.count - a.count);
  }, [summary]);

  const aging = useMemo(() => {
    if (!summary) return null;
    const avgBlocked = summary.blockedTasks.length
      ? summary.blockedTasks.reduce((s, x) => s + x.days, 0) / summary.blockedTasks.length
      : 0;
    const avgReview = summary.pendingReview.length
      ? summary.pendingReview.reduce((s, x) => s + x.days, 0) / summary.pendingReview.length
      : 0;
    const overduePct = summary.totalTasks
      ? Math.round((summary.overdueTasks / summary.totalTasks) * 100)
      : 0;
    return { avgBlocked, avgReview, overduePct };
  }, [summary]);

  const needle = q.trim().toLowerCase();
  const filtersActive =
    needle !== "" || focus !== "all" || officeId !== "" || categoryId !== "" || rangeDays !== "30";
  const clearFilters = () => {
    setQ("");
    setFocus("all");
    setOfficeId("");
    setCategoryId("");
    setRangeDays("30");
    setCustomFrom("");
    setCustomTo("");
  };
  const rangeLabel =
    rangeDays === "custom"
      ? `${customFrom || "…"} → ${customTo || "today"}`
      : `Last ${rangeDays} days`;

  const blockedShown = useMemo(
    () =>
      (summary?.blockedTasks ?? []).filter(
        (x) =>
          !needle ||
          [x.code, x.title, x.owner, x.reason ?? ""].some((v) => v.toLowerCase().includes(needle)),
      ),
    [summary, needle],
  );
  const reviewShown = useMemo(
    () =>
      (summary?.pendingReview ?? []).filter(
        (x) => !needle || [x.code, x.title, x.owner].some((v) => v.toLowerCase().includes(needle)),
      ),
    [summary, needle],
  );
  const workloadShown = useMemo(() => {
    const rows = (summary?.workload ?? []).filter(
      (w) => !needle || w.name.toLowerCase().includes(needle),
    );
    return [...rows].sort((a, b) =>
      sortKey === "name"
        ? a.name.localeCompare(b.name) * sortDir
        : (a[sortKey] - b[sortKey]) * sortDir,
    );
  }, [summary, needle, sortKey, sortDir]);
  const eventsShown = useMemo(
    () =>
      (system?.recentEvents ?? []).filter(
        (e) =>
          !needle ||
          [e.actor, e.actorRole ?? "", e.action].some((v) => v.toLowerCase().includes(needle)),
      ),
    [system, needle],
  );
  const monitorsShown = useMemo(
    () =>
      (uptime?.monitors ?? []).filter(
        (m) =>
          !needle || [m.name, m.url ?? "", m.status].some((v) => v.toLowerCase().includes(needle)),
      ),
    [uptime, needle],
  );
  const trend = useMemo(() => {
    const tl = summary?.timeline ?? [];
    const created = tl.reduce((n, d) => n + d.created, 0);
    const done = tl.reduce((n, d) => n + d.completed, 0);
    const half = Math.floor(tl.length / 2);
    const sum = (rows: typeof tl) => rows.reduce((n, d) => n + d.completed, 0);
    const first = sum(tl.slice(0, half));
    const second = sum(tl.slice(half));
    const change = first > 0 ? Math.round(((second - first) / first) * 100) : second > 0 ? 100 : 0;
    return { created, done, change };
  }, [summary]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(k);
      setSortDir(k === "name" ? 1 : -1);
    }
  };

  const refreshUptime = async () => {
    setUptimeRefreshing(true);
    try {
      await loadUptime();
    } catch {
      /* error banner handles it */
    } finally {
      setUptimeRefreshing(false);
    }
  };

  // Exports: the web builds files client-side (no export endpoint exists). On mobile the same
  // content is handed to the native share sheet as CSV text (opens in Excel / Sheets / Files).
  const buildExport = (full: boolean): { rows: (string | number)[][]; title: string } | null => {
    const day = new Date().toISOString().slice(0, 10);
    const gen = ["Generated", new Date().toLocaleString()];
    if (tab === "tasks" && summary) {
      const officeName = offices.find((o) => o.id === officeId)?.name ?? "All offices";
      const categoryName = categories.find((x) => x.id === categoryId)?.name ?? "All categories";
      const wl = full ? workloadShown : summary.workload;
      const bl = full ? blockedShown : summary.blockedTasks;
      const rv = full ? reviewShown : summary.pendingReview;
      const rows: (string | number)[][] = [
        [full ? "Task analytics" : "HAWL Task Analytics Report"],
        ["Range", rangeLabel],
        ...(full
          ? ([
              ["Office", officeName],
              ["Category", categoryName],
            ] as (string | number)[][])
          : []),
        ...(full && needle ? ([["Search", q.trim()]] as (string | number)[][]) : []),
        gen,
        [],
        ["Metric", "Value"],
        ["Total Tasks", summary.totalTasks],
        ["Completed", summary.completed],
        ["Completion Rate", `${summary.completionRate}%`],
        ["Overdue", summary.overdueTasks],
        ["Due Soon (3d)", summary.dueSoonTasks],
        ["Avg Days to Complete", summary.avgCompletionDays],
        ["On-Time Rate", `${summary.onTimeRate}%`],
        ...(full
          ? ([
              ["Created in period", trend.created],
              ["Completed in period", trend.done],
            ] as (string | number)[][])
          : []),
        [],
        ["Status Breakdown"],
        ["Status", "Count"],
        ...statusChartData.map((r) => [r.name, r.count]),
        [],
        ["Team Workload"],
        ["Member", "Active", "Blocked", "Review", "Total"],
        ...wl.map((w) => [w.name, w.active, w.blocked, w.review, w.total]),
        [],
        ["Blocked Tasks"],
        ["Code", "Title", "Owner", "Reason", "Days Blocked"],
        ...bl.map((b) => [b.code, b.title, b.owner, b.reason ?? "—", b.days]),
        [],
        ["Pending Review"],
        ["Code", "Title", "Owner", "Days Waiting"],
        ...rv.map((p) => [p.code, p.title, p.owner, p.days]),
        ...(full
          ? ([
              [],
              ["Timeline"],
              ["Date", "Created", "Completed"],
              ...summary.timeline.map((d) => [d.date, d.created, d.completed]),
            ] as (string | number)[][])
          : []),
      ];
      return { rows, title: `hawl-analytics-${day}.csv` };
    }
    if (tab === "system" && system) {
      const ev = full ? eventsShown : system.recentEvents;
      const rows: (string | number)[][] = [
        [full ? "System activity" : "HAWL System Health Report"],
        gen,
        [],
        ["Metric", "Value"],
        ["Total Users", system.totalUsers],
        ["Active Users", system.activeUsers],
        ["Inactive Users", system.inactiveUsers],
        ["New Tasks (7d)", system.newTasks7d],
        ["Failed Logins (24h)", system.failedLogins24h],
        ["Locked Accounts", system.lockedAccounts],
        [],
        ["Recent Events"],
        ["Actor", "Role", "Action", "Time"],
        ...ev.map((e) => [
          e.actor,
          e.actorRole ?? "—",
          e.action,
          new Date(e.createdAt).toLocaleString(),
        ]),
      ];
      return { rows, title: `hawl-system-${day}.csv` };
    }
    if (tab === "uptime" && uptime && uptime.mode === "data") {
      const ms = full ? monitorsShown : uptime.monitors;
      const rows: (string | number)[][] = [
        [full ? "Uptime and availability" : "HAWL Uptime Report"],
        gen,
        [],
        ["Monitor", "URL", "Status", "24h %", "7d %", "30d %", "Avg response (ms)"],
        ...ms.map((m) => [
          m.name,
          m.url ?? "—",
          m.status,
          m.uptime.day ?? "—",
          m.uptime.week ?? "—",
          m.uptime.month ?? "—",
          m.avgResponseMs ?? "—",
        ]),
      ];
      return { rows, title: `hawl-uptime-${day}.csv` };
    }
    return null;
  };

  const doExport = async (full: boolean) => {
    const out = buildExport(full);
    if (!out) return;
    setExporting(true);
    setExportError(null);
    try {
      await Share.share({ title: out.title, message: csvRows(out.rows) });
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  if (user && !canSeeReports(user)) {
    return (
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
        <Empty
          icon="lock-closed-outline"
          title={t("reports.accessDenied")}
          subtitle={t("reports.accessDenied.desc")}
        />
      </SafeAreaView>
    );
  }

  const tabs: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: "tasks", label: "Task Analytics", icon: "bar-chart-outline" },
    ...(isLeader
      ? ([
          { key: "system", label: "System Health", icon: "pulse-outline" },
          { key: "uptime", label: "Uptime & SLA", icon: "globe-outline" },
        ] as { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[])
      : []),
  ];

  const searchPlaceholder = t(
    tab === "tasks"
      ? "dash.search.tasks"
      : tab === "system"
        ? "dash.search.events"
        : "dash.search.monitors",
  );

  const sectionTitle = (
    title: string,
    sub: string,
    right?: React.ReactNode,
    icon?: React.ReactNode,
  ) => (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 12,
        gap: 8,
      }}
    >
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {icon}
          <Txt size={17} weight="800" style={{ flexShrink: 1 }}>
            {title}
          </Txt>
        </View>
        <Txt size={12} muted style={{ marginTop: 2 }}>
          {sub}
        </Txt>
      </View>
      {right}
    </View>
  );
  const emptyText = (s: string) => (
    <Txt size={14} muted align="center" style={{ paddingVertical: 28 }}>
      {s}
    </Txt>
  );

  const renderTaskList = (
    items: {
      id: string;
      code: string;
      title: string;
      days: number;
      owner: string;
      reason?: string | null;
    }[],
    color: string,
  ) =>
    items.map((task) => (
      <Pressable
        key={task.id}
        onPress={() => nav.navigate("TaskDetail", { id: task.id })}
        style={({ pressed }) => ({
          borderRadius: 12,
          borderWidth: 1,
          borderColor: pressed ? alpha(color, 0.5) : c.border,
          backgroundColor: c.app,
          padding: 12,
          marginBottom: 8,
        })}
      >
        <View
          style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 4 }}
        >
          <Txt
            size={12}
            color={c.faint}
            numberOfLines={1}
            style={{ flex: 1, fontFamily: FONT["600"] }}
          >
            {task.code}
          </Txt>
          <Txt size={10} weight="700" color={color}>
            {task.days}d
          </Txt>
        </View>
        <Txt size={14} weight="700" numberOfLines={2}>
          {task.title}
        </Txt>
        <Txt size={12} muted numberOfLines={2} style={{ marginTop: 2 }}>
          {task.owner}
          {task.reason ? ` · ${task.reason}` : ""}
        </Txt>
      </Pressable>
    ));

  const countBadge = (n: number, color: string) => (
    <View
      style={{
        borderRadius: 6,
        borderWidth: 1,
        borderColor: alpha(color, 0.2),
        backgroundColor: alpha(color, 0.1),
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      <Txt size={12} weight="700" color={color}>
        {n}
      </Txt>
    </View>
  );

  const renderTasks = (s: SummaryData) => {
    const totalStatus = statusChartData.reduce((n, r) => n + r.count, 0);
    const buckets = (() => {
      const tl = s.timeline;
      const size = Math.max(1, Math.ceil(tl.length / 30));
      const out: { label: string; created: number; completed: number }[] = [];
      for (let i = 0; i < tl.length; i += size) {
        const part = tl.slice(i, i + size);
        out.push({
          label: part[0].date.slice(5),
          created: part.reduce((n, d) => n + d.created, 0),
          completed: part.reduce((n, d) => n + d.completed, 0),
        });
      }
      return out;
    })();
    const maxB = Math.max(1, ...buckets.map((b) => Math.max(b.created, b.completed)));
    const maxW = Math.max(1, ...workloadShown.map((w) => w.active + w.blocked + w.review));
    return (
      <View style={{ gap: 16 }}>
        <KpiGrid>
          <KpiCard icon="bar-chart-outline" label="Total Tasks" value={s.totalTasks} />
          <KpiCard
            icon="checkmark-circle-outline"
            label="Completion Rate"
            value={`${s.completionRate}%`}
            color={c.emerald}
            sub={`${s.completed} completed`}
          />
          <KpiCard
            icon="time-outline"
            label="Overdue"
            value={s.overdueTasks}
            color={c.red}
            sub={`${s.dueSoonTasks} due in 3 days`}
          />
          <KpiCard
            icon="arrow-up-outline"
            label="On-Time Rate"
            value={`${s.onTimeRate}%`}
            color={c.accent}
            sub={`Avg ${s.avgCompletionDays}d to complete`}
          />
        </KpiGrid>
        {aging ? (
          <KpiGrid>
            <KpiCard
              icon="ban-outline"
              label="Avg Blocked Age"
              value={`${aging.avgBlocked.toFixed(1)}d`}
              color={c.red}
              sub={`${s.blockedTasks.length} blocked`}
            />
            <KpiCard
              icon="file-tray-outline"
              label="Avg Review Wait"
              value={`${aging.avgReview.toFixed(1)}d`}
              color={c.violet}
              sub={`${s.pendingReview.length} pending`}
            />
            <KpiCard
              icon="alert-circle-outline"
              label="Overdue Share"
              value={`${aging.overduePct}%`}
              color={c.amber}
              sub={`${s.overdueTasks} of ${s.totalTasks}`}
            />
          </KpiGrid>
        ) : null}
        <KpiGrid>
          <KpiCard
            icon="file-tray-outline"
            label={t("dash.kpi.created")}
            value={trend.created}
            sub={rangeLabel}
          />
          <KpiCard
            icon="checkmark-circle-outline"
            label={t("dash.kpi.completed")}
            value={trend.done}
            color={c.emerald}
            sub={rangeLabel}
          />
          <KpiCard
            icon="arrow-up-outline"
            label={t("dash.kpi.trend")}
            value={`${trend.change > 0 ? "+" : ""}${trend.change}%`}
            color={trend.change >= 0 ? c.emerald : c.red}
            sub={t("dash.kpi.trend.sub")}
          />
        </KpiGrid>

        <Card>
          {sectionTitle("Workflow Distribution", "Tasks by current status")}
          {statusChartData.length === 0 || totalStatus === 0 ? (
            emptyText("No tasks in this period.")
          ) : (
            <>
              <View
                style={{
                  flexDirection: "row",
                  height: 14,
                  borderRadius: 7,
                  overflow: "hidden",
                  marginBottom: 14,
                }}
              >
                {statusChartData.map((r) => (
                  <View
                    key={r.status}
                    style={{
                      flex: r.count,
                      backgroundColor:
                        STATUS_COLOR[r.status as keyof typeof STATUS_COLOR] ?? c.slate,
                      marginEnd: 2,
                    }}
                  />
                ))}
              </View>
              {statusChartData.map((r) => (
                <View
                  key={r.status}
                  style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 }}
                >
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor:
                        STATUS_COLOR[r.status as keyof typeof STATUS_COLOR] ?? c.slate,
                    }}
                  />
                  <Txt size={13} muted style={{ flex: 1 }}>
                    {r.name}
                  </Txt>
                  <Txt size={13} weight="700">
                    {r.count}
                  </Txt>
                  <Txt size={11} muted style={{ width: 44, textAlign: "right" }}>
                    {Math.round((r.count / totalStatus) * 100)}%
                  </Txt>
                </View>
              ))}
            </>
          )}
        </Card>

        <Card>
          {sectionTitle("Activity Timeline", `Tasks created vs. completed (${rangeLabel})`)}
          {buckets.length === 0 ? (
            emptyText("No activity in this period.")
          ) : (
            <>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-end",
                  height: 130,
                  gap: 3,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                }}
              >
                {buckets.map((b) => (
                  <View
                    key={b.label}
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "flex-end",
                      gap: 1,
                      height: "100%",
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        height: `${(b.created / maxB) * 100}%`,
                        minHeight: b.created ? 2 : 0,
                        backgroundColor: c.accent,
                        borderTopLeftRadius: 2,
                        borderTopRightRadius: 2,
                      }}
                    />
                    <View
                      style={{
                        flex: 1,
                        height: `${(b.completed / maxB) * 100}%`,
                        minHeight: b.completed ? 2 : 0,
                        backgroundColor: c.emerald,
                        borderTopLeftRadius: 2,
                        borderTopRightRadius: 2,
                      }}
                    />
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
                <Txt size={10} color={c.faint}>
                  {buckets[0].label}
                </Txt>
                <Txt size={10} color={c.faint}>
                  max {maxB}
                </Txt>
                <Txt size={10} color={c.faint}>
                  {buckets[buckets.length - 1].label}
                </Txt>
              </View>
              <View style={{ flexDirection: "row", gap: 16, marginTop: 10 }}>
                {[
                  { l: "Created", col: c.accent },
                  { l: "Completed", col: c.emerald },
                ].map((x) => (
                  <View key={x.l} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View
                      style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: x.col }}
                    />
                    <Txt size={12} muted>
                      {x.l}
                    </Txt>
                  </View>
                ))}
              </View>
            </>
          )}
        </Card>

        <Card>
          {sectionTitle("Team Workload", "Active tasks per team member")}
          {workloadShown.length === 0 ? (
            emptyText("No active tasks assigned yet.")
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
              >
                {(
                  [
                    ["name", t("dash.col.member")],
                    ["active", t("dash.col.active")],
                    ["blocked", t("dash.col.blocked")],
                    ["review", t("dash.col.review")],
                    ["total", t("dash.col.total")],
                  ] as [SortKey, string][]
                ).map(([k, lab]) => (
                  <Chip
                    key={k}
                    active={sortKey === k}
                    onPress={() => toggleSort(k)}
                    label={`${lab}${sortKey === k ? (sortDir === 1 ? " ↑" : " ↓") : ""}`}
                  />
                ))}
              </ScrollView>
              {workloadShown.map((w) => (
                <View
                  key={w.id}
                  style={{ borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 12 }}
                >
                  <Txt size={14} weight="700" numberOfLines={1}>
                    {w.name}
                  </Txt>
                  <View
                    style={{
                      flexDirection: "row",
                      height: 8,
                      borderRadius: 4,
                      overflow: "hidden",
                      backgroundColor: c.app,
                      marginVertical: 8,
                    }}
                  >
                    <View
                      style={{ width: `${(w.active / maxW) * 100}%`, backgroundColor: c.accent }}
                    />
                    <View
                      style={{ width: `${(w.blocked / maxW) * 100}%`, backgroundColor: c.red }}
                    />
                    <View
                      style={{ width: `${(w.review / maxW) * 100}%`, backgroundColor: c.violet }}
                    />
                  </View>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Txt size={12} color={c.accent}>
                      {t("dash.col.active")} {w.active}
                    </Txt>
                    <Txt size={12} color={c.red}>
                      {t("dash.col.blocked")} {w.blocked}
                    </Txt>
                    <Txt size={12} color={c.violet}>
                      {t("dash.col.review")} {w.review}
                    </Txt>
                    <Txt size={12} muted>
                      {t("dash.col.total")} {w.total}
                    </Txt>
                  </View>
                </View>
              ))}
            </>
          )}
        </Card>

        {focus !== "review" ? (
          <Card>
            {sectionTitle(
              "Blocked Tasks",
              "Oldest first",
              countBadge(blockedShown.length, c.red),
              <Ionicons name="ban-outline" size={18} color={c.red} />,
            )}
            {blockedShown.length === 0
              ? emptyText(t("dash.empty.blocked"))
              : renderTaskList(blockedShown, c.red)}
          </Card>
        ) : null}
        {focus !== "blocked" ? (
          <Card>
            {sectionTitle(
              "Pending Review",
              "Waiting for approval",
              countBadge(reviewShown.length, c.violet),
              <Ionicons name="file-tray-outline" size={18} color={c.violet} />,
            )}
            {reviewShown.length === 0
              ? emptyText(t("dash.empty.review"))
              : renderTaskList(reviewShown, c.violet)}
          </Card>
        ) : null}
      </View>
    );
  };

  const renderSystem = (s: SystemData) => (
    <View style={{ gap: 16 }}>
      <KpiGrid>
        <KpiCard
          icon="people-outline"
          label="Active Accounts"
          value={s.activeUsers}
          color={c.emerald}
          sub={`${s.inactiveUsers} inactive`}
        />
        <KpiCard icon="bar-chart-outline" label="New Tasks (7d)" value={s.newTasks7d} />
        <KpiCard
          icon="shield-outline"
          label="Failed Logins (24h)"
          value={s.failedLogins24h}
          color={c.amber}
        />
        <KpiCard
          icon="lock-closed-outline"
          label="Locked Accounts"
          value={s.lockedAccounts}
          color={c.red}
        />
      </KpiGrid>
      <Card>
        {sectionTitle("Recent Security Events", "Live view of the last 15 audit events")}
        {eventsShown.length === 0
          ? emptyText("No recent activity.")
          : eventsShown.map((e) => (
              <View
                key={e.id}
                style={{ borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 10, gap: 4 }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <Txt size={14} weight="700" style={{ flex: 1 }} numberOfLines={1}>
                    {e.actor}
                  </Txt>
                  <Txt size={12} muted>
                    {e.actorRole ?? "—"}
                  </Txt>
                </View>
                <View
                  style={{
                    alignSelf: "flex-start",
                    backgroundColor: c.app,
                    borderRadius: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <Txt size={11} color={c.accent}>
                    {e.action}
                  </Txt>
                </View>
                <Txt size={12} muted>
                  {formatDateTime(e.createdAt)}
                </Txt>
              </View>
            ))}
      </Card>
    </View>
  );

  const uptimeColor = (r: number | null) =>
    r == null ? c.border : r >= 99.5 ? c.emerald : r >= 99 ? c.emerald : r >= 95 ? c.amber : c.red;

  const renderUptime = (u: UptimeData) => (
    <View style={{ gap: 16 }}>
      {u.mode === "none" ? (
        <Card>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View
              style={{
                padding: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: alpha(c.accent, 0.2),
                backgroundColor: alpha(c.accent, 0.1),
                alignSelf: "flex-start",
              }}
            >
              <Ionicons name="globe-outline" size={22} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt size={17} weight="900">
                Live status monitoring isn't available yet
              </Txt>
              <Txt size={14} muted style={{ marginTop: 4 }}>
                Availability data will appear here once your administrator connects an UptimeRobot
                status page.
              </Txt>
            </View>
          </View>
        </Card>
      ) : null}
      {u.mode === "link" && u.statusPageUrl ? (
        <Card>
          <View style={{ flexDirection: "row", gap: 12, marginBottom: 14 }}>
            <View
              style={{
                padding: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: alpha(c.accent, 0.2),
                backgroundColor: alpha(c.accent, 0.1),
                alignSelf: "flex-start",
              }}
            >
              <Ionicons name="globe-outline" size={22} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt size={17} weight="900">
                Live uptime status
              </Txt>
              <Txt size={14} muted style={{ marginTop: 4 }}>
                Real-time availability, response time, and incident history are published on the
                HAWL status page.
              </Txt>
            </View>
          </View>
          <Button
            title="Open status page"
            icon="open-outline"
            onPress={() => void Linking.openURL(u.statusPageUrl ?? "")}
          />
        </Card>
      ) : null}
      {u.mode === "data" && u.overall ? (
        <>
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              gap: 12,
              borderColor: alpha(u.overall.monitorsDown > 0 ? "#EF4444" : "#10B981", 0.3),
              backgroundColor: alpha(u.overall.monitorsDown > 0 ? "#EF4444" : "#10B981", 0.1),
            }}
          >
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <Ionicons
                name={u.overall.monitorsDown > 0 ? "cloud-offline-outline" : "wifi-outline"}
                size={22}
                color={u.overall.monitorsDown > 0 ? c.red : c.emerald}
              />
              <View style={{ flex: 1 }}>
                <Txt size={14} weight="900">
                  {u.overall.monitorsDown > 0
                    ? `${u.overall.monitorsDown} of ${u.overall.totalMonitors} monitors are down`
                    : "All monitored services are operational"}
                </Txt>
                <Txt size={12} muted style={{ marginTop: 2 }}>
                  Snapshot generated {new Date(u.generatedAt).toLocaleString()}
                </Txt>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {u.statusPageUrl ? (
                <Button
                  small
                  variant="secondary"
                  title="Status page"
                  icon="open-outline"
                  onPress={() => void Linking.openURL(u.statusPageUrl ?? "")}
                />
              ) : null}
              <Button
                small
                title="Refresh"
                icon="refresh"
                busy={uptimeRefreshing}
                onPress={() => void refreshUptime()}
              />
            </View>
          </View>
          <KpiGrid>
            <KpiCard
              icon="speedometer-outline"
              label="30d Uptime"
              value={u.overall.uptime30d != null ? `${u.overall.uptime30d.toFixed(2)}%` : "—"}
              color={
                u.overall.uptime30d == null
                  ? c.primary
                  : u.overall.uptime30d >= 99.5
                    ? c.emerald
                    : u.overall.uptime30d >= 99
                      ? c.amber
                      : c.red
              }
            />
            <KpiCard
              icon="server-outline"
              label="Monitors"
              value={u.overall.totalMonitors}
              sub={`${u.overall.monitorsDown} down`}
            />
            <KpiCard
              icon="timer-outline"
              label="Avg Response"
              value={u.overall.avgResponseMs != null ? `${u.overall.avgResponseMs}ms` : "—"}
              color={c.accent}
            />
            <KpiCard
              icon="pulse-outline"
              label="Healthy"
              value={u.monitors.filter((m) => m.status === "up").length}
              color={c.emerald}
              sub={`of ${u.monitors.length}`}
            />
          </KpiGrid>
          {monitorsShown.length === 0 ? (
            <Card>{emptyText("No monitors match.")}</Card>
          ) : (
            monitorsShown.map((m) => (
              <Card key={m.id}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor:
                        m.status === "up"
                          ? c.emerald
                          : m.status === "down"
                            ? c.red
                            : m.status === "paused"
                              ? c.faint
                              : c.amber,
                    }}
                  />
                  <Txt size={15} weight="700" numberOfLines={1} style={{ flex: 1 }}>
                    {m.name}
                  </Txt>
                </View>
                {m.url ? (
                  <Txt size={11} color={c.faint} numberOfLines={1} style={{ marginTop: 2 }}>
                    {m.url}
                  </Txt>
                ) : null}
                <View style={{ flexDirection: "row", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
                  {m.avgResponseMs != null ? (
                    <Txt size={11} muted>
                      {m.avgResponseMs}ms avg
                    </Txt>
                  ) : null}
                  {m.lastDownAt ? (
                    <Txt size={11} muted>
                      last down {new Date(m.lastDownAt).toLocaleDateString()}
                    </Txt>
                  ) : null}
                </View>
                <View style={{ gap: 10, marginTop: 14 }}>
                  {(
                    [
                      ["24h", m.uptime.day],
                      ["7d", m.uptime.week],
                      ["30d", m.uptime.month],
                    ] as [string, number | null][]
                  ).map(([lab, v]) => (
                    <View key={lab}>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          marginBottom: 4,
                        }}
                      >
                        <Txt size={10} weight="700" muted>
                          {lab}
                        </Txt>
                        <Txt size={10} weight="700">
                          {v != null ? `${v.toFixed(2)}%` : "—"}
                        </Txt>
                      </View>
                      <Bar pct={v ?? 0} color={uptimeColor(v)} />
                    </View>
                  ))}
                </View>
              </Card>
            ))
          )}
        </>
      ) : null}
    </View>
  );

  const skeleton = (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Skeleton style={{ flex: 1, height: 96, borderRadius: 16 }} />
        <Skeleton style={{ flex: 1, height: 96, borderRadius: 16 }} />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Skeleton style={{ flex: 1, height: 96, borderRadius: 16 }} />
        <Skeleton style={{ flex: 1, height: 96, borderRadius: 16 }} />
      </View>
      <Skeleton style={{ height: 220, borderRadius: 16 }} />
    </View>
  );

  const exportable =
    (tab === "tasks" && !!summary) ||
    (tab === "system" && !!system) ||
    (tab === "uptime" && uptime?.mode === "data");

  return (
    <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onPull()}
            tintColor={c.accent}
          />
        }
      >
        <PageHeader
          eyebrow="Insights"
          title={t("reports.title")}
          subtitle={t("reports.subtitle")}
        />

        <View style={{ gap: 8, marginBottom: 16 }}>
          <Button
            title={t("dash.excel")}
            icon="document-text-outline"
            variant="secondary"
            busy={exporting}
            disabled={exporting || loading || !exportable}
            onPress={() => void doExport(true)}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                title="CSV"
                icon="download-outline"
                variant="secondary"
                disabled={!exportable}
                onPress={() => void doExport(false)}
              />
            </View>
          </View>
          {exportError ? (
            <Txt size={12} color={c.red}>
              {exportError}
            </Txt>
          ) : null}
        </View>

        {tabs.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, marginBottom: 16 }}
          >
            {tabs.map((x) => (
              <Pressable
                key={x.key}
                onPress={() => setTab(x.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === x.key }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  minHeight: 44,
                  paddingHorizontal: 16,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: tab === x.key ? c.accent : c.border,
                  backgroundColor: tab === x.key ? alpha(c.accent, 0.12) : c.panel,
                }}
              >
                <Ionicons name={x.icon} size={16} color={tab === x.key ? c.accent : c.muted} />
                <Txt size={14} weight="700" color={tab === x.key ? c.accent : c.muted}>
                  {x.label}
                </Txt>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <Ionicons name="bar-chart-outline" size={16} color={c.accent} />
            <Txt size={14} weight="700" color={c.accent}>
              Task Analytics
            </Txt>
          </View>
        )}

        <View style={{ gap: 12, marginBottom: 16 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.panel,
              paddingHorizontal: 12,
              gap: 8,
            }}
          >
            <Ionicons name="search" size={16} color={c.faint} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={searchPlaceholder}
              placeholderTextColor={c.faint}
              accessibilityLabel={t("common.search")}
              style={{
                flex: 1,
                color: c.primary,
                fontFamily: FONT["700"],
                fontSize: 14,
                paddingVertical: 10,
              }}
            />
            {q ? (
              <Pressable onPress={() => setQ("")} accessibilityLabel={t("dash.clear")} hitSlop={10}>
                <Ionicons name="close" size={16} color={c.muted} />
              </Pressable>
            ) : null}
          </View>
          {tab === "tasks" ? (
            <>
              <SelectField<RangeKey>
                label={t("dash.range")}
                value={rangeDays}
                onChange={setRangeDays}
                options={RANGE_OPTIONS.map((o) => ({
                  value: o,
                  label: o === "custom" ? t("dash.range.custom") : t("dash.range.last", { n: o }),
                }))}
              />
              {rangeDays === "custom" ? (
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <DateField
                    label={t("dash.range.from")}
                    value={customFrom}
                    onChange={setCustomFrom}
                  />
                  <DateField label={t("dash.range.to")} value={customTo} onChange={setCustomTo} />
                </View>
              ) : null}
              <SelectField<string>
                label={t("dash.office")}
                value={officeId}
                onChange={setOfficeId}
                options={[
                  { value: "", label: t("dash.office.all") },
                  ...offices.map((o) => ({ value: o.id, label: o.name })),
                ]}
              />
              <SelectField<string>
                label={t("dash.category")}
                value={categoryId}
                onChange={setCategoryId}
                options={[
                  { value: "", label: t("dash.category.all") },
                  ...categories.map((x) => ({ value: x.id, label: x.name })),
                ]}
              />
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}
              >
                <Ionicons name="filter" size={14} color={c.faint} />
                {(["all", "blocked", "review"] as const).map((f) => (
                  <Chip
                    key={f}
                    active={focus === f}
                    onPress={() => setFocus(f)}
                    label={t(
                      f === "all"
                        ? "dash.focus.all"
                        : f === "blocked"
                          ? "dash.focus.blocked"
                          : "dash.focus.review",
                    )}
                  />
                ))}
              </View>
            </>
          ) : null}
          {filtersActive ? (
            <Button
              small
              variant="secondary"
              icon="close"
              title={t("dash.clear.all")}
              onPress={clearFilters}
            />
          ) : null}
        </View>

        {loading ? (
          skeleton
        ) : error ? (
          <ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} />
        ) : tab === "tasks" && summary ? (
          renderTasks(summary)
        ) : tab === "system" && system ? (
          renderSystem(system)
        ) : tab === "uptime" && uptime ? (
          renderUptime(uptime)
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
