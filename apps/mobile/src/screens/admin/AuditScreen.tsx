import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Share, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import {
  Banner,
  Button,
  Empty,
  ErrorState,
  Modal,
  Screen,
  Skeleton,
  Txt,
} from "../../components/ui";
import { DateField, SelectField } from "../../components/TaskUI";
import {
  AdminApi,
  type AuditEntry,
  type AuditVerifyResult,
  type HierarchyRow,
} from "../../api/admin";
import { ListCard, PageHeader, SearchBar, errText, useDebounced } from "./shared";

const ACTION_COMMON = [
  "auth.login",
  "auth.login_failed",
  "auth.login_locked",
  "auth.logout",
  "auth.password_changed",
  "auth.password_reset",
  "auth.2fa_enabled",
  "auth.2fa_disabled",
  "auth.impersonate_start",
  "auth.impersonate_stop",
  "user.invited",
  "user.updated",
  "user.deactivated",
  "user.reactivated",
  "user.unlocked",
  "user.reset_link_generated",
  "user.invite_revoked",
];
const ENTITIES = ["User", "Invite", "Task", "Office", "Category"];
const TAKE = 50;

function formatTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function csvCell(v: string | number): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function AuditScreen() {
  const { palette: c } = usePrefs();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const q = useDebounced(searchInput).trim();
  const [actorId, setActorId] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [actors, setActors] = useState<HierarchyRow[]>([]);

  const [detail, setDetail] = useState<AuditEntry | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<AuditVerifyResult | null>(null);

  const seq = useRef(0);
  const filtersActive =
    q !== "" || actorId !== "" || action !== "" || entityType !== "" || from !== "" || to !== "";

  useEffect(() => {
    AdminApi.lite()
      .then(setActors)
      .catch(() => undefined);
  }, []);

  const load = useCallback(
    async (mode: "reset" | "more" | "pull", skip: number) => {
      const my = ++seq.current;
      if (mode === "reset") setLoading(true);
      if (mode === "more") setMore(true);
      if (mode === "pull") setRefreshing(true);
      try {
        const r = await AdminApi.audit(TAKE, skip, { q, actorId, action, entityType, from, to });
        if (my !== seq.current) return;
        setEntries((prev) => (mode === "more" ? [...prev, ...r.data] : r.data));
        setTotal(r.meta.total);
        setError(null);
      } catch (e) {
        if (my !== seq.current) return;
        setError(errText(e, "Failed to load audit log"));
      } finally {
        if (my === seq.current) {
          setLoading(false);
          setMore(false);
          setRefreshing(false);
        }
      }
    },
    [q, actorId, action, entityType, from, to],
  );

  useEffect(() => {
    void load("reset", 0);
  }, [load]);

  function resetFilters() {
    setSearchInput("");
    setActorId("");
    setAction("");
    setEntityType("");
    setFrom("");
    setTo("");
  }

  async function runVerify() {
    setVerifyOpen(true);
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyResult(null);
    try {
      setVerifyResult(await AdminApi.verifyAudit(from || undefined, to || undefined));
    } catch (e) {
      setVerifyError(errText(e, "Verification failed"));
    } finally {
      setVerifyBusy(false);
    }
  }

  async function exportCsv() {
    const rows: (string | number)[][] = [
      [
        "Timestamp",
        "Actor",
        "Role",
        "Action",
        "Entity Type",
        "Entity ID",
        "IP",
        "User Agent",
        "Hash",
        "Prev Hash",
      ],
      ...entries.map((e) => [
        e.createdAt,
        e.actor?.fullName ?? "System",
        e.actor?.role ?? "",
        e.action,
        e.entityType ?? "",
        e.entityId ?? "",
        e.ip ?? "",
        e.userAgent ?? "",
        e.hash,
        e.prevHash ?? "",
      ]),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
    try {
      await Share.share({
        title: `hawl-audit-${new Date().toISOString().slice(0, 10)}.csv`,
        message: csv,
      });
    } catch {
      /* dismissed */
    }
  }

  const actionTone = (a: string): string => {
    if (a.includes("failed") || a.includes("locked") || a.includes("deactivated")) return c.red;
    if (a.includes("impersonate") || a.includes("2fa")) return c.amber;
    if (a.includes("login") || a.includes("logout")) return c.blue;
    return c.slate;
  };
  const ActionBadge = ({ a }: { a: string }) => {
    const col = actionTone(a);
    return (
      <View
        style={{
          alignSelf: "flex-start",
          backgroundColor: alpha(col, 0.1),
          borderColor: alpha(col, 0.2),
          borderWidth: 1,
          borderRadius: 6,
          paddingHorizontal: 8,
          paddingVertical: 3,
        }}
      >
        <Txt size={11} weight="700" color={col}>
          {a}
        </Txt>
      </View>
    );
  };

  const renderItem = ({ item: e }: { item: AuditEntry }) => (
    <ListCard onPress={() => setDetail(e)}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <ActionBadge a={e.action} />
        <Txt size={11} muted>
          {formatTime(e.createdAt)}
        </Txt>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
        <Ionicons name="person-outline" size={12} color={c.muted} />
        <Txt size={13} weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
          {e.actor?.fullName ?? "System"}
        </Txt>
        {e.actor?.role ? (
          <Txt size={10} weight="700" upper muted>
            {e.actor.role}
          </Txt>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
        <Txt size={12} color={c.secondary}>
          {e.entityType ? `${e.entityType}${e.entityId ? `:${e.entityId.slice(0, 8)}` : ""}` : "—"}
        </Txt>
        <Txt size={12} muted>
          {e.ip ?? "—"}
        </Txt>
      </View>
    </ListCard>
  );

  const header = (
    <View>
      <PageHeader
        eyebrow="Administration"
        title="Audit Log"
        subtitle="Immutable, hash-chained record of every action in the system."
        action={
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Button
              small
              variant="secondary"
              icon="shield-checkmark-outline"
              title="Verify chain"
              onPress={() => void runVerify()}
            />
            <Button
              small
              variant="secondary"
              icon="download-outline"
              title="CSV"
              disabled={entries.length === 0}
              onPress={() => void exportCsv()}
            />
          </View>
        }
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <SearchBar
        value={searchInput}
        onChangeText={setSearchInput}
        placeholder="Search action, entity ID, or IP…"
      />
      <View style={{ gap: 12, marginBottom: 12 }}>
        <SelectField<string>
          value={actorId}
          onChange={setActorId}
          options={[
            { value: "", label: "All actors" },
            ...actors.map((a) => ({ value: a.id, label: a.fullName })),
          ]}
        />
        <SelectField<string>
          value={action}
          onChange={setAction}
          options={[
            { value: "", label: "All actions" },
            ...ACTION_COMMON.map((a) => ({ value: a, label: a })),
          ]}
        />
        <SelectField<string>
          value={entityType}
          onChange={setEntityType}
          options={[
            { value: "", label: "All entities" },
            ...ENTITIES.map((a) => ({ value: a, label: a })),
          ]}
        />
        <View style={{ flexDirection: "row", gap: 12 }}>
          <DateField label="From" value={from} onChange={setFrom} />
          <DateField label="To" value={to} onChange={setTo} />
        </View>
        {filtersActive ? (
          <Button small variant="ghost" icon="close" title="Clear" onPress={resetFilters} />
        ) : null}
      </View>
      {total > 0 ? (
        <Txt size={12} weight="700" muted style={{ marginBottom: 12 }}>
          {`Showing ${Math.min(entries.length, total).toLocaleString()} of ${total.toLocaleString()}`}
        </Txt>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (loading && entries.length === 0) {
    body = (
      <View style={{ padding: 16, gap: 12 }}>
        <Skeleton style={{ height: 40, width: 200 }} />
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} style={{ height: 90, borderRadius: 16 }} />
        ))}
      </View>
    );
  } else if (error && entries.length === 0 && !filtersActive) {
    body = <ErrorState message={error} onRetry={() => void load("reset", 0)} />;
  } else {
    body = (
      <FlatList
        data={entries}
        keyExtractor={(e) => e.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? (
            <View />
          ) : (
            <Empty
              icon="document-text-outline"
              title="No audit entries match these filters."
              action={
                filtersActive ? (
                  <Button small icon="close" title="Clear filters" onPress={resetFilters} />
                ) : undefined
              }
            />
          )
        }
        ListFooterComponent={
          more ? <ActivityIndicator color={c.accent} style={{ padding: 16 }} /> : undefined
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!more && !loading && entries.length < total) void load("more", entries.length);
        }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("pull", 0)}
            tintColor={c.accent}
          />
        }
      />
    );
  }

  const Field2 = ({ label, value, mono }: { label: string; value: string; mono?: boolean }) => (
    <View style={{ marginBottom: 14 }}>
      <Txt size={10} weight="700" tracking={0.08} upper muted style={{ marginBottom: 4 }}>
        {label}
      </Txt>
      <Txt
        size={mono ? 12 : 14}
        weight={mono ? "500" : "700"}
        color={mono ? c.secondary : c.primary}
        selectable
      >
        {value}
      </Txt>
    </View>
  );
  const hashBox = (label: string, value: string | null, gold?: boolean) => (
    <View style={{ marginBottom: 14 }}>
      <Txt size={10} weight="700" tracking={0.08} upper muted style={{ marginBottom: 4 }}>
        {label}
      </Txt>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View
          style={{
            flex: 1,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.app,
            borderRadius: 8,
            padding: 8,
          }}
        >
          <Txt size={10} selectable color={gold ? c.accent : c.muted}>
            {value ?? "(genesis)"}
          </Txt>
        </View>
        {value ? (
          <Button
            small
            variant="secondary"
            icon="copy-outline"
            title=""
            onPress={() => void Share.share({ message: value })}
          />
        ) : null}
      </View>
    </View>
  );

  const vr = verifyResult;
  return (
    <Screen pad={false}>
      {body}

      <Modal
        visible={!!detail}
        onClose={() => setDetail(null)}
        title="Audit entry"
        description={detail ? formatTime(detail.createdAt) : ""}
      >
        {detail ? (
          <View>
            <Field2
              label="Actor"
              value={`${detail.actor?.fullName ?? "System"}${detail.actor?.role ? ` · ${detail.actor.role}` : ""}`}
            />
            <View style={{ marginBottom: 14 }}>
              <Txt size={10} weight="700" tracking={0.08} upper muted style={{ marginBottom: 4 }}>
                Action
              </Txt>
              <ActionBadge a={detail.action} />
            </View>
            <Field2 label="Entity" value={detail.entityType ?? "—"} mono />
            <Field2 label="Entity ID" value={detail.entityId ?? "—"} mono />
            <Field2 label="IP" value={detail.ip ?? "—"} mono />
            <Field2 label="User agent" value={detail.userAgent ?? "—"} mono />
            {detail.meta ? (
              <View style={{ marginBottom: 14 }}>
                <Txt size={10} weight="700" tracking={0.08} upper muted style={{ marginBottom: 4 }}>
                  Metadata
                </Txt>
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.app,
                    borderRadius: 8,
                    padding: 10,
                  }}
                >
                  <Txt size={11} color={c.secondary} selectable>
                    {JSON.stringify(detail.meta, null, 2)}
                  </Txt>
                </View>
              </View>
            ) : null}
            {hashBox("Hash", detail.hash, true)}
            {hashBox("Previous hash", detail.prevHash)}
            <Button small variant="secondary" title="Close" onPress={() => setDetail(null)} />
          </View>
        ) : null}
      </Modal>

      <Modal
        visible={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        title="Verify audit chain"
        description="Recompute each entry's hash and confirm the chain links are intact. Uses the current date range (empty = all entries, up to 5,000)."
      >
        {verifyBusy ? (
          <View style={{ alignItems: "center", padding: 24, gap: 12 }}>
            <ActivityIndicator size="large" color={c.accent} />
            <Txt weight="700" color={c.secondary}>
              Verifying chain…
            </Txt>
          </View>
        ) : null}
        {verifyError ? <Banner tone="danger">{verifyError}</Banner> : null}
        {vr ? (
          <View style={{ gap: 12 }}>
            {vr.total === 0 ? (
              <Txt muted align="center">
                No audit entries to verify in this range.
              </Txt>
            ) : vr.tampered === 0 && vr.chainIntact && vr.contentIntact ? (
              <View style={{ alignItems: "center" }}>
                <Ionicons name="checkmark-circle" size={40} color={c.emerald} />
                <Txt weight="800" color={c.emerald}>
                  Chain intact
                </Txt>
                <Txt size={12} color={c.emerald} align="center">
                  {`All ${vr.total.toLocaleString()} entries verified. Hashes and links all match.`}
                </Txt>
              </View>
            ) : vr.chainIntact && !vr.contentIntact ? (
              <View style={{ alignItems: "center" }}>
                <Ionicons name="warning" size={40} color={c.amber} />
                <Txt weight="800" color={c.amber} align="center">
                  Chain links OK — hash recipe mismatch
                </Txt>
                <Txt size={12} color={c.amber} align="center">
                  All prevHash/hash links are intact. Individual hashes don't match our recomputed
                  values, which usually means the audit lib uses a different hash recipe.
                </Txt>
              </View>
            ) : (
              <View style={{ alignItems: "center" }}>
                <Ionicons name="warning" size={40} color={c.red} />
                <Txt weight="800" color={c.red}>
                  Chain broken
                </Txt>
                <Txt size={12} color={c.red} align="center">
                  {`${vr.tampered} of ${vr.total.toLocaleString()} entries failed verification.${vr.brokenAt ? ` First broken entry: ${vr.brokenAt}` : ""}`}
                </Txt>
              </View>
            )}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[
                { l: "Checked", v: vr.total, col: c.primary },
                { l: "Verified", v: vr.verified, col: c.emerald },
                { l: "Failed", v: vr.tampered, col: vr.tampered > 0 ? c.red : c.muted },
              ].map((s) => (
                <View
                  key={s.l}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.app,
                  }}
                >
                  <Txt size={22} weight="800" color={s.col}>
                    {s.v.toLocaleString()}
                  </Txt>
                  <Txt size={10} weight="700" upper muted>
                    {s.l}
                  </Txt>
                </View>
              ))}
            </View>
            {vr.capped ? (
              <Txt size={12} color={c.amber} align="center">
                Only the first 5,000 entries were verified. Narrow the date range for a complete
                check.
              </Txt>
            ) : null}
            <Button
              small
              variant="secondary"
              icon="refresh"
              title="Re-run verification"
              disabled={verifyBusy}
              onPress={() => void runVerify()}
            />
          </View>
        ) : null}
      </Modal>
    </Screen>
  );
}
