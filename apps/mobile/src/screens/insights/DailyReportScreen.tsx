import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { ApiError } from "../../api/client";
import {
  InsightsApi,
  type CoordinatorReportStatus,
  type MyReportState,
  type OverviewState,
} from "../../api/insights";
import { useAuth } from "../../auth/AuthContext";
import { DateField } from "../../components/TaskUI";
import { Button, Card, Chip, Empty, ErrorState, Loading, Pill, Txt } from "../../components/ui";
import { useBoardRealtime } from "../../realtime/RealtimeProvider";
import { usePrefs } from "../../prefs";
import { alpha, FONT } from "../../theme";
import { Notice, PageHeader } from "./common";

const MAX_LEN = 2000;

const STATUS_LABEL: Record<CoordinatorReportStatus, string> = {
  SUBMITTED: "Submitted",
  LATE: "Submitted late",
  MISSING: "Not submitted",
  NOT_REQUIRED: "Not required (Friday)",
};
const ROLE_LABEL: Record<string, string> = {
  FACULTY_COORDINATOR: "Faculty Coordinator",
  LABS_COORDINATOR: "Labs Coordinator",
};

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Mogadishu",
});
const dateFmt = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const prettyDate = (ymd: string) => dateFmt.format(new Date(`${ymd}T12:00:00Z`));

export function DailyReportScreen() {
  const { palette: c } = usePrefs();
  const { user } = useAuth();

  if (!user) return <Loading />;
  if (user.role === "FACULTY_COORDINATOR" || user.role === "LABS_COORDINATOR") {
    return <CoordinatorView />;
  }
  if (user.role === "DEAN" || user.role === "DEPUTY") return <OverviewView />;

  return (
    <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
      <Empty
        icon="file-tray-outline"
        title="Access Restricted"
        subtitle={`Daily reports are only accessible to Faculty Coordinators, Labs Coordinators, the Dean, and the Deputy Dean. Your current role (${user.role.replace(/_/g, " ")}) does not have access to this page.`}
      />
    </SafeAreaView>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <Txt size={10} weight="800" tracking={0.05} upper muted style={{ marginBottom: 6 }}>
      {children}
    </Txt>
  );
}

function CoordinatorView() {
  const { palette: c } = usePrefs();
  const [state, setState] = useState<MyReportState | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await InsightsApi.myReport();
      setState(res);
      setBody(res.report?.body ?? "");
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load your report.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ],
        copyToCacheDirectory: false,
      });
      if (!r.canceled && r.assets[0]) setAttachment(r.assets[0].name);
    } catch {
      setError("Could not open the file picker.");
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await InsightsApi.saveMyReport(body, attachment ? `uploads/${attachment}` : undefined);
      setSaved(true);
      setAttachment(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your report.");
    } finally {
      setBusy(false);
    }
  };

  const onPull = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!state && !error) return <Loading />;
  if (!state)
    return (
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
        <ErrorState message={error ?? ""} onRetry={() => void load()} />
      </SafeAreaView>
    );

  const pastDeadline = new Date() > new Date(state.deadline);

  return (
    <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 16 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onPull()}
              tintColor={c.accent}
            />
          }
        >
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <PageHeader
                eyebrow="CECIT"
                icon="document-text-outline"
                title="Daily Report"
                subtitle={prettyDate(state.today)}
              />
            </View>
          </View>

          <Card style={{ flexDirection: "row", gap: 12 }}>
            <Ionicons name="time-outline" size={16} color={c.accent} style={{ marginTop: 2 }} />
            <Txt size={14} muted style={{ flex: 1 }}>
              {state.requiredToday ? (
                <>
                  Your academic report is due every day by{" "}
                  <Txt size={14} weight="700">
                    {timeFmt.format(new Date(state.deadline))}
                  </Txt>{" "}
                  (Hargeisa time), except Fridays.
                </>
              ) : (
                "No report is required today (Friday). You can still submit one if you wish."
              )}
            </Txt>
          </Card>

          <Card style={{ gap: 16 }}>
            {error ? <Notice tone="error">{error}</Notice> : null}
            <View>
              <Label>Today's academic report</Label>
              <TextInput
                value={body}
                onChangeText={(v) => {
                  setBody(v.slice(0, MAX_LEN));
                  setSaved(false);
                }}
                multiline
                textAlignVertical="top"
                placeholder="Briefly summarise today's academic activities, issues that need attention, and plans for tomorrow…"
                placeholderTextColor={c.faint}
                style={{
                  minHeight: 150,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                  color: c.primary,
                  fontFamily: FONT["500"],
                  fontSize: 14,
                  padding: 14,
                }}
              />
            </View>

            <View>
              <Label>Attach Document (Optional)</Label>
              <Pressable
                onPress={() => void pick()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 14,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderStyle: "dashed",
                  borderColor: c.border,
                  backgroundColor: alpha(c.app, 0.5),
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: alpha(c.accent, 0.1),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="cloud-upload-outline" size={20} color={c.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt size={14} weight="700" numberOfLines={1}>
                    {attachment ?? "Tap to upload a file"}
                  </Txt>
                  <Txt size={12} muted style={{ marginTop: 2 }}>
                    PDF, DOCX, or XLSX up to 5MB
                  </Txt>
                </View>
                {attachment ? (
                  <Pressable onPress={() => setAttachment(null)} hitSlop={10}>
                    <Txt size={12} weight="700" color={c.red}>
                      Remove
                    </Txt>
                  </Pressable>
                ) : null}
              </Pressable>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <Txt size={12} muted>
                {body.length}/{MAX_LEN}
                {state.report?.late ? " · submitted after the deadline" : ""}
              </Txt>
              {saved ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={c.emerald} />
                  <Txt size={12} weight="700" color={c.emerald}>
                    Saved
                  </Txt>
                </View>
              ) : null}
            </View>
            <Button
              title={busy ? "Saving…" : state.report ? "Update report" : "Submit report"}
              busy={busy}
              disabled={busy || body.trim().length < 10}
              onPress={() => void submit()}
            />
            {!state.report && pastDeadline && state.requiredToday ? (
              <Txt size={12} weight="700" color={c.amber}>
                The deadline has passed — this report will be marked as late.
              </Txt>
            ) : null}
          </Card>

          {state.history.length > 0 ? (
            <View style={{ gap: 12 }}>
              <Txt size={14} weight="900" tracking={0.05} upper muted>
                Recent reports
              </Txt>
              {state.history.map((r) => {
                const isOpen = open === r.id;
                return (
                  <View
                    key={r.id}
                    style={{
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: isOpen ? alpha(c.accent, 0.4) : c.border,
                      backgroundColor: c.panel,
                      overflow: "hidden",
                    }}
                  >
                    <Pressable
                      onPress={() => setOpen(isOpen ? null : r.id)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        padding: 16,
                        minHeight: 44,
                      }}
                    >
                      <View style={{ flex: 1, gap: 6 }}>
                        <Txt size={14} weight="700">
                          {prettyDate(r.reportDate)}
                        </Txt>
                        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                          {r.attachmentUrl ? <Pill label="Attachment" color={c.blue} /> : null}
                          {r.late ? <Pill label="Late" color={c.amber} /> : null}
                        </View>
                      </View>
                      <Ionicons
                        name={isOpen ? "chevron-up" : "chevron-down"}
                        size={16}
                        color={c.muted}
                      />
                    </Pressable>
                    {isOpen ? (
                      <View
                        style={{
                          borderTopWidth: 1,
                          borderTopColor: c.border,
                          backgroundColor: alpha(c.app, 0.3),
                          padding: 16,
                        }}
                      >
                        <Txt size={14} selectable style={{ lineHeight: 21 }}>
                          {r.body}
                        </Txt>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function OverviewView() {
  const { palette: c, t } = usePrefs();
  const [date, setDate] = useState("");
  const [state, setState] = useState<OverviewState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | CoordinatorReportStatus>("ALL");

  const load = useCallback(async (d?: string) => {
    try {
      const res = await InsightsApi.overview(d);
      setState(res);
      setDate(res.date);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load reports.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useBoardRealtime(() => {
    void load(date);
  });

  useEffect(() => {
    const id = setInterval(() => void load(date || undefined), 15000);
    return () => clearInterval(id);
  }, [load, date]);

  const filtered = useMemo(() => {
    if (!state) return [];
    const n = search.toLowerCase();
    return state.coordinators.filter((x) => {
      const okSearch =
        x.fullName.toLowerCase().includes(n) || (x.office?.name ?? "").toLowerCase().includes(n);
      return okSearch && (filter === "ALL" || x.status === filter);
    });
  }, [state, search, filter]);

  const counts = useMemo(() => {
    const k = { SUBMITTED: 0, LATE: 0, MISSING: 0, NOT_REQUIRED: 0 };
    state?.coordinators.forEach((x) => (k[x.status] += 1));
    return k;
  }, [state]);

  const statusColor = (s: CoordinatorReportStatus) =>
    s === "SUBMITTED" ? c.emerald : s === "LATE" ? c.amber : s === "MISSING" ? c.red : c.slate;

  const onPull = async () => {
    setRefreshing(true);
    await load(date || undefined);
    setRefreshing(false);
  };

  if (!state && !error) return <Loading />;
  if (!state)
    return (
      <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
        <ErrorState message={error ?? ""} onRetry={() => void load()} />
      </SafeAreaView>
    );

  const searching = search !== "" || filter !== "ALL";

  return (
    <SafeAreaView edges={["left", "right"]} style={{ flex: 1, backgroundColor: c.app }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 16 }}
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
          eyebrow="CECIT"
          icon="document-text-outline"
          title="Coordinator Daily Reports"
          subtitle={prettyDate(state.date)}
        />

        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
            <DateField
              label="Date"
              value={date}
              onChange={(v) => {
                setDate(v);
                if (v) void load(v);
              }}
            />
            <View style={{ paddingBottom: 14 }}>
              <Txt size={12} muted>
                {counts.SUBMITTED + counts.LATE} submitted · {counts.MISSING} missing
              </Txt>
            </View>
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: 44,
              gap: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.app,
              paddingHorizontal: 12,
            }}
          >
            <Ionicons name="search" size={16} color={c.muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search coordinator..."
              placeholderTextColor={c.faint}
              accessibilityLabel={t("common.search")}
              style={{
                flex: 1,
                color: c.primary,
                fontFamily: FONT["500"],
                fontSize: 14,
                paddingVertical: 10,
              }}
            />
          </View>
        </Card>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {(["ALL", "SUBMITTED", "LATE", "MISSING"] as const).map((tab) => (
            <Chip
              key={tab}
              active={filter === tab}
              onPress={() => setFilter(tab)}
              label={tab === "ALL" ? "All Coordinators" : STATUS_LABEL[tab]}
            />
          ))}
        </ScrollView>

        {!state.required ? (
          <Notice tone="info">Friday: daily reports are not required.</Notice>
        ) : null}

        {filtered.length === 0 ? (
          <Empty
            icon="file-tray-outline"
            title={searching ? "No results found" : "No coordinators yet"}
            subtitle={
              searching
                ? "Try adjusting your search or filters to find what you're looking for."
                : "There are no coordinator accounts to display at this time."
            }
          />
        ) : (
          filtered.map((x) => (
            <Card key={x.id}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 8,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Txt size={17} weight="700">
                    {x.fullName}
                  </Txt>
                  <Txt size={12} muted weight="500" style={{ marginTop: 2 }}>
                    {ROLE_LABEL[x.role] ?? x.role}
                    {x.office?.name ? ` · ${x.office.name}` : ""}
                  </Txt>
                </View>
              </View>
              <View style={{ marginTop: 10 }}>
                <Pill
                  label={`${STATUS_LABEL[x.status]}${x.report ? ` · ${timeFmt.format(new Date(x.report.submittedAt))}` : ""}`}
                  color={statusColor(x.status)}
                />
              </View>
              {x.report ? (
                <View
                  style={{
                    marginTop: 14,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: alpha(c.border, 0.5),
                    backgroundColor: alpha(c.app, 0.5),
                    padding: 14,
                  }}
                >
                  <Txt size={14} selectable style={{ lineHeight: 21 }}>
                    {x.report.body}
                  </Txt>
                  {x.report.attachmentUrl ? (
                    <View
                      style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 12 }}
                    >
                      <Ionicons name="attach" size={14} color={c.accent} />
                      <Txt size={12} weight="700" color={c.accent}>
                        View Attached Document
                      </Txt>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
