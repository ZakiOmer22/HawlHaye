import React, { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { Api } from "../../api/endpoints";
import type { PendingDelegation } from "../../api/types";
import { Button, Card, Empty, ErrorState, Pill, Screen, Txt } from "../../components/ui";
import { formatDate } from "../../lib/format";
import { useLoad } from "../../lib/useLoad";
import { usePrefs } from "../../prefs";
import { AlertLine, CountBadge, ListSkeleton, PageHeader, useErrText, useNav } from "./common";

export function DelegationsScreen() {
  const { t, palette: c } = usePrefs();
  const nav = useNav();
  const errText = useErrText();
  const { data, error, loading, refreshing, reload, silentReload } = useLoad(
    () => Api.pendingDelegations(),
    [],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function respond(d: PendingDelegation, action: "ACCEPTED" | "DECLINED") {
    setBusyId(d.id);
    setActionError(null);
    try {
      await Api.respondDelegation(d.task.id, d.id, action);
      await silentReload();
    } catch (e) {
      setActionError(errText(e, "Failed to respond to delegation"));
    } finally {
      setBusyId(null);
    }
  }

  if (error && !data)
    return (
      <Screen pad={false}>
        <ErrorState
          title="Failed to load inbox"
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
        keyExtractor={(d) => d.id}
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
              eyebrow={t("nav.delegations")}
              title={t("delegations.title")}
              subtitle={t("delegations.subtitle")}
              below={
                data ? (
                  <CountBadge value={data.length} label={t("delegations.pending")} />
                ) : undefined
              }
            />
            {actionError ? <AlertLine message={actionError} /> : null}
          </View>
        }
        ListEmptyComponent={
          loading || !data ? (
            <ListSkeleton rows={2} height={160} />
          ) : (
            <Empty
              icon="file-tray-outline"
              title={t("delegations.empty.title")}
              subtitle={t("delegations.empty.desc")}
            />
          )
        }
        renderItem={({ item: d }) => {
          const busy = busyId === d.id;
          const over = !!d.task.dueDate && new Date(d.task.dueDate) < new Date();
          return (
            <Card style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
                    {d.task.code}
                  </Txt>
                </View>
                <Pill label={t("delegations.pending")} color={c.amber} />
              </View>
              <Pressable
                onPress={() => nav.navigate("TaskDetail", { id: d.task.id })}
                accessibilityRole="button"
              >
                <Txt size={18} weight="700" numberOfLines={2}>
                  {d.task.title}
                </Txt>
              </Pressable>
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <Txt size={10} weight="800" tracking={0.05} upper muted>
                    {t("delegations.from")}:
                  </Txt>
                  <Txt size={12} weight="500">
                    {d.delegatedBy?.fullName ?? "Unknown"}
                  </Txt>
                </View>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <Txt size={10} weight="800" tracking={0.05} upper muted>
                    {t("board.table.dueDate")}:
                  </Txt>
                  <Txt size={12} weight="500" color={over ? c.red : c.primary}>
                    {d.task.dueDate ? formatDate(d.task.dueDate) : "None"}
                  </Txt>
                </View>
              </View>
              {d.reason ? (
                <View
                  style={{
                    backgroundColor: c.app,
                    borderColor: c.border,
                    borderWidth: 1,
                    borderRadius: 8,
                    padding: 12,
                  }}
                >
                  <Txt size={12} muted style={{ fontStyle: "italic" }}>
                    {`"${d.reason}"`}
                  </Txt>
                </View>
              ) : null}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  title={t("delegations.accept")}
                  icon="checkmark-circle-outline"
                  busy={busy}
                  disabled={busy}
                  onPress={() => void respond(d, "ACCEPTED")}
                  style={{ flex: 1 }}
                />
                <Button
                  title={t("delegations.decline")}
                  icon="close-circle-outline"
                  variant="danger"
                  disabled={busy}
                  onPress={() => void respond(d, "DECLINED")}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          );
        }}
      />
    </Screen>
  );
}
