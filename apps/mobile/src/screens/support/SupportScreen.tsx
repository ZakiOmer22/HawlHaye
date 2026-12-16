import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, RefreshControl, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SupportApi, type SupportTicketRow, type TicketStatus } from "../../api/support";
import {
  Button,
  Card,
  Empty,
  ErrorState,
  Field,
  Modal,
  Pill,
  Skeleton,
  Txt,
  Screen,
} from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { PRIORITIES } from "../../api/types";
import type { Priority } from "../../api/types";
import {
  CATEGORY_MAP,
  PRIORITY_MAP,
  STATUSES,
  STATUS_MAP,
  errMsg,
  statusColor,
  ticketNo,
  useNav,
} from "./common";
import { formatDateTime } from "../../lib/format";

export function SupportScreen() {
  const { t, palette: c } = usePrefs();
  const nav = useNav();
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "ALL">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("Technical Issue");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async (mode: "initial" | "pull" | "silent") => {
    if (mode === "pull") setRefreshing(true);
    try {
      const r = await SupportApi.tickets();
      if (!alive.current) return;
      setTickets(r);
      setError(null);
    } catch (e) {
      if (alive.current && mode !== "silent") setError(errMsg(e, "Failed to load tickets."));
    } finally {
      if (alive.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load("initial");
    const id = setInterval(() => void load("silent"), 5000);
    return () => {
      alive.current = false;
      clearInterval(id);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return tickets.filter(
      (x) =>
        (x.subject.toLowerCase().includes(q) || x.id.toLowerCase().includes(q)) &&
        (statusFilter === "ALL" || x.status === statusFilter) &&
        (categoryFilter === "ALL" || x.category === categoryFilter),
    );
  }, [tickets, search, statusFilter, categoryFilter]);

  async function create() {
    setBusy(true);
    setFormError(null);
    try {
      const row = await SupportApi.createTicket({
        subject,
        description: message,
        category,
        priority,
      });
      setTickets((p) => [{ ...row, replies: row.replies ?? [] }, ...p]);
      setOpen(false);
      setSubject("");
      setMessage("");
    } catch (e) {
      setFormError(errMsg(e, "Failed to create ticket."));
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <View>
      <View style={{ marginBottom: 16 }}>
        <Txt size={26} weight="900" tracking={-0.025}>
          {t("support.title")}
        </Txt>
        <Txt size={14} color={c.secondary} style={{ marginTop: 4, marginBottom: 16 }}>
          {t("support.subtitle")}
        </Txt>
        <Button title={t("support.new_ticket")} icon="add" onPress={() => setOpen(true)} />
      </View>
      <Card style={{ gap: 12, marginBottom: 16 }}>
        <View style={{ justifyContent: "center" }}>
          <Ionicons
            name="search"
            size={16}
            color={c.muted}
            style={{ position: "absolute", start: 12, zIndex: 1 }}
          />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search tickets..."
            placeholderTextColor={c.faint}
            style={{
              backgroundColor: c.app,
              borderColor: c.border,
              borderWidth: 1,
              borderRadius: 12,
              paddingStart: 36,
              paddingEnd: 16,
              paddingVertical: 11,
              color: c.primary,
              fontSize: 14,
            }}
          />
        </View>
        <SelectField<TicketStatus | "ALL">
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "ALL", label: "All Statuses" },
            ...STATUSES.map((s) => ({ value: s, label: t(STATUS_MAP[s]) })),
          ]}
        />
        <SelectField<string>
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={[
            { value: "ALL", label: "All Categories" },
            ...Object.keys(CATEGORY_MAP).map((k) => ({ value: k, label: t(CATEGORY_MAP[k]) })),
          ]}
        />
      </Card>
      {error ? <ErrorState message={error} onRetry={() => void load("initial")} /> : null}
    </View>
  );

  if (loading && tickets.length === 0)
    return (
      <Screen>
        <Skeleton style={{ height: 40, width: 200, marginBottom: 16 }} />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} style={{ height: 96, borderRadius: 16, marginBottom: 12 }} />
        ))}
      </Screen>
    );

  return (
    <Screen pad={false}>
      <FlatList
        data={filtered}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("pull")}
            tintColor={c.accent}
          />
        }
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Empty
            icon="help-buoy-outline"
            title={t("support.no_tickets")}
            subtitle="No tickets match your search or filters."
            action={
              <Button
                variant="secondary"
                small
                title="Clear Filters"
                onPress={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setCategoryFilter("ALL");
                }}
              />
            }
          />
        }
        renderItem={({ item }) => (
          <Card onPress={() => nav.navigate("TicketDetail", { id: item.id })}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
                marginBottom: 6,
              }}
            >
              <Txt size={12} weight="700" muted>
                {ticketNo(item.id)}
              </Txt>
              <Pill label={t(STATUS_MAP[item.status])} color={statusColor(item.status, c)} />
              <Pill
                label={t(CATEGORY_MAP[item.category] ?? "support.category.other")}
                color={c.muted}
                bg={c.app}
                border={c.border}
              />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Txt size={16} weight="700" numberOfLines={2}>
                  {item.subject}
                </Txt>
                <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name="time-outline" size={13} color={c.muted} />
                    <Txt size={12} weight="700" muted>
                      {formatDateTime(item.createdAt)}
                    </Txt>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name="file-tray-outline" size={13} color={c.muted} />
                    <Txt size={12} weight="700" muted>
                      {item.replies.length} Replies
                    </Txt>
                  </View>
                </View>
              </View>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: c.app,
                  borderColor: alpha(c.border, 1),
                  borderWidth: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="arrow-forward" size={18} color={c.muted} />
              </View>
            </View>
          </Card>
        )}
      />
      <Modal
        visible={open}
        onClose={() => setOpen(false)}
        title={t("support.create_ticket")}
        description={t("support.no_tickets_desc")}
      >
        <Field
          label={t("support.form.subject")}
          value={subject}
          onChangeText={setSubject}
          placeholder={t("support.form.subject_placeholder")}
        />
        <View style={{ gap: 12, marginBottom: 16 }}>
          <SelectField<string>
            label={t("support.category.select")}
            value={category}
            onChange={setCategory}
            options={Object.keys(CATEGORY_MAP).map((k) => ({
              value: k,
              label: t(CATEGORY_MAP[k]),
            }))}
          />
          <SelectField<Priority>
            label={t("support.priority.select")}
            value={priority}
            onChange={setPriority}
            options={PRIORITIES.map((p) => ({ value: p, label: t(PRIORITY_MAP[p]) }))}
          />
        </View>
        <Field
          label={t("support.form.description")}
          value={message}
          onChangeText={setMessage}
          multiline
          numberOfLines={4}
          placeholder={t("support.form.description_placeholder")}
        />
        {formError ? (
          <Txt size={13} weight="700" color={c.red} style={{ marginBottom: 12 }}>
            {formError}
          </Txt>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            variant="secondary"
            small
            title={t("support.form.cancel")}
            onPress={() => setOpen(false)}
            style={{ flex: 1 }}
          />
          <Button
            small
            icon="send"
            title={t("support.form.submit")}
            busy={busy}
            disabled={!subject || !message}
            onPress={() => void create()}
            style={{ flex: 1 }}
          />
        </View>
      </Modal>
    </Screen>
  );
}
