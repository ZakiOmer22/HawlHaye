import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { Banner, Chip, ErrorState, Screen, Skeleton, Txt } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import { ApiError } from "../../api/client";
import { useLoad } from "../../lib/useLoad";
import { AdminApi } from "../../api/admin";
import { ListCard, PageHeader } from "./shared";

const COORDINATOR_ROLES = ["FACULTY_COORDINATOR", "LABS_COORDINATOR"];

export function HierarchyScreen() {
  const { palette: c } = usePrefs();
  const {
    data: users,
    error,
    loading,
    refreshing,
    reload,
    silentReload,
  } = useLoad(() => AdminApi.lite(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const list = useMemo(() => users ?? [], [users]);
  const coordinators = useMemo(
    () => list.filter((u) => COORDINATOR_ROLES.includes(u.role)),
    [list],
  );
  const technicians = useMemo(() => list.filter((u) => u.role === "LAB_TECHNICIAN"), [list]);
  const administrators = useMemo(() => list.filter((u) => u.role === "ADMINISTRATOR"), [list]);

  async function save(
    id: string,
    body: { supervisorId?: string | null; coordinatorIds?: string[] },
  ) {
    setBusy(id);
    setSaved(null);
    setSaveError(null);
    try {
      await AdminApi.setHierarchy(id, body);
      setSaved(id);
      await silentReload();
    } catch (e) {
      setSaveError(e instanceof ApiError ? e.message : "Could not save. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  if (loading && !users) {
    return (
      <Screen>
        <Skeleton style={{ height: 40, width: 220, marginBottom: 16 }} />
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} style={{ height: 90, borderRadius: 16, marginBottom: 12 }} />
        ))}
      </Screen>
    );
  }
  if (error && !users) {
    const msg =
      error.includes("403") || /forbidden|permission/i.test(error)
        ? "Only the Dean, Deputy or system administrator can set reporting lines."
        : "Could not load users.";
    return (
      <Screen>
        <ErrorState message={msg} onRetry={reload} />
      </Screen>
    );
  }

  const Saved = ({ id }: { id: string }) =>
    saved === id ? <Ionicons name="checkmark-circle" size={18} color={c.emerald} /> : null;

  return (
    <Screen pad={false}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={c.accent} />
        }
      >
        <PageHeader
          eyebrow="Admin"
          title="Reporting Lines"
          subtitle="Coordinators see the tasks of the people who report to them. Set the lines here."
        />
        {saveError ? <Banner tone="danger">{saveError}</Banner> : null}

        <Txt size={13} weight="800" tracking={0.05} upper muted style={{ marginBottom: 12 }}>
          Lab Technicians report to
        </Txt>
        {technicians.length === 0 ? (
          <Txt size={14} muted style={{ marginBottom: 12 }}>
            No Lab Technicians yet.
          </Txt>
        ) : null}
        {technicians.map((u) => (
          <ListCard key={u.id}>
            <View
              style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}
            >
              <View style={{ flex: 1 }}>
                <Txt weight="700">{u.fullName}</Txt>
                <Txt size={12} muted>
                  {u.email}
                </Txt>
              </View>
              <Saved id={u.id} />
            </View>
            <SelectField<string>
              value={u.supervisorId ?? ""}
              placeholder="No supervisor"
              onChange={(v) => void save(u.id, { supervisorId: v || null })}
              options={[
                { value: "", label: "No supervisor" },
                ...coordinators.map((x) => ({ value: x.id, label: x.fullName })),
              ]}
            />
            {busy === u.id ? (
              <Txt size={11} muted style={{ marginTop: 6 }}>
                …
              </Txt>
            ) : null}
          </ListCard>
        ))}

        <Txt
          size={13}
          weight="800"
          tracking={0.05}
          upper
          muted
          style={{ marginTop: 20, marginBottom: 12 }}
        >
          Administrators work for
        </Txt>
        {administrators.length === 0 ? (
          <Txt size={14} muted>
            No Administrators yet.
          </Txt>
        ) : null}
        {administrators.map((u) => {
          const linked = new Set(u.coordinatorLinks.map((l) => l.coordinatorId));
          return (
            <ListCard key={u.id}>
              <View
                style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}
              >
                <View style={{ flex: 1 }}>
                  <Txt weight="700">{u.fullName}</Txt>
                  <Txt size={12} muted>
                    {u.email}
                  </Txt>
                </View>
                <Saved id={u.id} />
              </View>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 8,
                  opacity: busy === u.id ? 0.5 : 1,
                }}
              >
                {coordinators.map((x) => {
                  const on = linked.has(x.id);
                  return (
                    <Chip
                      key={x.id}
                      label={x.fullName}
                      active={on}
                      onPress={() => {
                        if (busy === u.id) return;
                        const next = new Set(linked);
                        if (on) next.delete(x.id);
                        else next.add(x.id);
                        void save(u.id, { coordinatorIds: [...next] });
                      }}
                    />
                  );
                })}
              </View>
            </ListCard>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
