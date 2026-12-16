import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import type { TranslationKey } from "../../i18n/en";
import { alpha } from "../../theme";
import {
  Banner,
  Button,
  Chip,
  Empty,
  ErrorState,
  Field,
  Modal,
  Screen,
  Skeleton,
  Txt,
} from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import { useLoad } from "../../lib/useLoad";
import { AdminApi, type AdminOffice, type OfficeType } from "../../api/admin";
import {
  ActionItem,
  DeleteSheet,
  ChipRow,
  FormButtons,
  Label,
  ListCard,
  OptionPills,
  PageHeader,
  ReasonSheet,
  SearchBar,
  SmallIconButton,
  StatGrid,
  StatusPill,
  errText,
  useDebounced,
} from "./shared";

type FilterType = "all" | OfficeType;
type FilterStatus = "all" | "active" | "inactive";
type IconName = keyof typeof Ionicons.glyphMap;

const OFFICE_TYPES: { value: OfficeType; labelKey: TranslationKey; icon: IconName }[] = [
  { value: "FACULTY", labelKey: "admin.offices.type.faculty", icon: "business-outline" },
  { value: "LABS", labelKey: "admin.offices.type.labs", icon: "flask-outline" },
  {
    value: "ADMINISTRATION",
    labelKey: "admin.offices.type.administration",
    icon: "briefcase-outline",
  },
];
const TYPE_TABS: { value: FilterType; labelKey: TranslationKey }[] = [
  { value: "all", labelKey: "admin.offices.type.all" },
  { value: "FACULTY", labelKey: "admin.offices.type.faculty" },
  { value: "LABS", labelKey: "admin.offices.type.labs" },
  { value: "ADMINISTRATION", labelKey: "admin.offices.type.administration" },
];
const REASON_KEYS: TranslationKey[] = [
  "admin.offices.reason.merged",
  "admin.offices.reason.unused",
  "admin.offices.reason.renamed",
  "admin.offices.reason.budget",
  "admin.offices.reason.restructuring",
];

export function OfficesScreen() {
  const { t, palette: c } = usePrefs();
  const { data, error, loading, refreshing, reload, silentReload } = useLoad(
    () => AdminApi.offices(),
    [],
  );

  const [search, setSearch] = useState("");
  const q = useDebounced(search).trim().toLowerCase();
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");
  const [view, setView] = useState<"grid" | "list">("grid");

  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<OfficeType>("FACULTY");
  const [creating, setCreating] = useState(false);

  const [actions, setActions] = useState<AdminOffice | null>(null);
  const [edit, setEdit] = useState<AdminOffice | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<OfficeType>("FACULTY");
  const [deactivate, setDeactivate] = useState<AdminOffice | null>(null);
  const [del, setDel] = useState<AdminOffice | null>(null);

  const offices = useMemo(() => data ?? [], [data]);
  const stats = useMemo(
    () => ({
      total: offices.length,
      active: offices.filter((o) => o.active).length,
      inactive: offices.filter((o) => !o.active).length,
      labs: offices.filter((o) => o.type === "LABS").length,
    }),
    [offices],
  );
  const filtered = useMemo(
    () =>
      offices.filter((o) => {
        const s = !q || o.name.toLowerCase().includes(q);
        const ty = filterType === "all" || o.type === filterType;
        const st =
          filterStatus === "all" ||
          (filterStatus === "active" && o.active) ||
          (filterStatus === "inactive" && !o.active);
        return s && ty && st;
      }),
    [offices, q, filterType, filterStatus],
  );
  const filtersActive = q !== "" || filterType !== "all" || filterStatus !== "all";

  const typeLabel = (ty: OfficeType) => {
    const m = OFFICE_TYPES.find((o) => o.value === ty);
    return m ? t(m.labelKey) : ty;
  };
  const typeColor = (ty: OfficeType) =>
    ty === "FACULTY" ? c.blue : ty === "LABS" ? c.violet : c.accent;

  async function run(id: string, fn: () => Promise<unknown>, ok: string, fallback: string) {
    setBusyId(id);
    setActionError(null);
    try {
      await fn();
      setNotice(ok);
      await silentReload();
      return true;
    } catch (e) {
      setActionError(errText(e, fallback));
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function create() {
    setCreating(true);
    setActionError(null);
    try {
      await AdminApi.createOffice({ name, type });
      setNotice(t("admin.offices.announce.created", { name }));
      setName("");
      setType("FACULTY");
      setCreateOpen(false);
      await silentReload();
    } catch (e) {
      setActionError(errText(e, t("admin.offices.error.create")));
    } finally {
      setCreating(false);
    }
  }
  const reactivate = (o: AdminOffice) =>
    run(
      o.id,
      () => AdminApi.updateOffice(o.id, { active: true }),
      t("admin.offices.announce.reactivated", { name: o.name }),
      t("admin.offices.error.reactivate"),
    );
  async function saveEdit() {
    if (!edit) return;
    if (!editName.trim()) {
      setActionError(t("admin.offices.error.nameRequired"));
      return;
    }
    const ok = await run(
      edit.id,
      () => AdminApi.updateOffice(edit.id, { name: editName.trim(), type: editType }),
      t("admin.offices.announce.updated", { name: edit.name }),
      t("admin.offices.error.update"),
    );
    if (ok) setEdit(null);
  }
  async function confirmDeactivate(reason: string, note: string) {
    if (!deactivate) return;
    const ok = await run(
      deactivate.id,
      () => AdminApi.deactivateOffice(deactivate.id, reason, note || undefined),
      t("admin.offices.announce.deactivated", { name: deactivate.name, reason }),
      t("admin.offices.error.deactivate"),
    );
    if (ok) setDeactivate(null);
  }
  async function confirmDelete() {
    if (!del) return;
    const ok = await run(
      del.id,
      () => AdminApi.deleteOffice(del.id),
      t("admin.offices.announce.deleted", { name: del.name }),
      t("admin.offices.error.delete"),
    );
    if (ok) setDel(null);
  }
  function openEdit(o: AdminOffice) {
    setActionError(null);
    setEdit(o);
    setEditName(o.name);
    setEditType(o.type);
  }
  function openDeactivate(o: AdminOffice) {
    setActionError(null);
    setDeactivate(o);
  }

  const typePills = OFFICE_TYPES.map((o) => ({
    value: o.value,
    label: t(o.labelKey),
    icon: o.icon,
  }));

  const renderItem = ({ item: o }: { item: AdminOffice }) => {
    const meta = OFFICE_TYPES.find((x) => x.value === o.type);
    const col = typeColor(o.type);
    const busy = busyId === o.id;
    const status = (
      <StatusPill
        tone={o.active ? "ok" : "bad"}
        icon={o.active ? undefined : "ban"}
        label={o.active ? t("admin.offices.status.active") : t("admin.offices.status.inactive")}
      />
    );
    const title = (
      <Txt
        size={16}
        weight="800"
        color={o.active ? c.primary : c.muted}
        style={o.active ? undefined : { textDecorationLine: "line-through" }}
        numberOfLines={2}
      >
        {o.name}
      </Txt>
    );
    if (view === "list")
      return (
        <ListCard style={{ padding: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Ionicons name={meta?.icon ?? "business-outline"} size={18} color={col} />
            <View style={{ flex: 1, gap: 6 }}>
              {title}
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <StatusPill tone="off" label={typeLabel(o.type)} />
                {status}
              </View>
            </View>
            <SmallIconButton
              icon={o.active ? "ban" : "checkmark-circle-outline"}
              label={
                o.active
                  ? t("admin.offices.action.deactivate")
                  : t("admin.offices.action.reactivate")
              }
              disabled={busy}
              onPress={() => (o.active ? openDeactivate(o) : void reactivate(o))}
            />
            <SmallIconButton
              icon="ellipsis-horizontal"
              label={t("admin.offices.action.more")}
              disabled={busy}
              onPress={() => setActions(o)}
            />
          </View>
        </ListCard>
      );
    return (
      <ListCard>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: alpha(col, 0.1),
              borderWidth: 1,
              borderColor: alpha(col, 0.2),
            }}
          >
            <Ionicons name={meta?.icon ?? "business-outline"} size={18} color={col} />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            {title}
            <Txt size={11} weight="700" tracking={0.05} upper color={col}>
              {typeLabel(o.type)}
            </Txt>
          </View>
          <SmallIconButton
            icon="ellipsis-horizontal"
            label={t("admin.offices.action.more")}
            disabled={busy}
            onPress={() => setActions(o)}
          />
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 14,
            paddingTop: 12,
            borderTopWidth: 1,
            borderTopColor: c.border,
          }}
        >
          {status}
          <Button
            small
            variant={o.active ? "secondary" : "primary"}
            icon={o.active ? "ban" : "checkmark-circle-outline"}
            busy={busy}
            title={
              o.active ? t("admin.offices.action.deactivate") : t("admin.offices.action.reactivate")
            }
            onPress={() => (o.active ? openDeactivate(o) : void reactivate(o))}
          />
        </View>
      </ListCard>
    );
  };

  const header = (
    <View>
      <PageHeader
        eyebrow={t("nav.offices")}
        title={t("admin.offices.title")}
        subtitle={t("admin.offices.subtitle")}
        action={
          <Button
            title={t("admin.offices.add")}
            icon="add"
            small
            onPress={() => {
              setActionError(null);
              setCreateOpen(true);
            }}
          />
        }
      />
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      {actionError && !createOpen && !edit && !deactivate && !del ? (
        <Banner tone="danger">{actionError}</Banner>
      ) : null}
      <StatGrid
        items={[
          {
            icon: "layers-outline",
            label: t("admin.offices.stats.total"),
            value: stats.total,
            color: c.primary,
          },
          {
            icon: "checkmark-circle-outline",
            label: t("admin.offices.stats.active"),
            value: stats.active,
            color: c.emerald,
          },
          {
            icon: "ban",
            label: t("admin.offices.stats.inactive"),
            value: stats.inactive,
            color: c.red,
          },
          {
            icon: "flask-outline",
            label: t("admin.offices.stats.labs"),
            value: stats.labs,
            color: c.violet,
          },
        ]}
      />
      <ChipRow>
        {TYPE_TABS.map((tab) => (
          <Chip
            key={tab.value}
            label={t(tab.labelKey)}
            active={filterType === tab.value}
            onPress={() => setFilterType(tab.value)}
          />
        ))}
      </ChipRow>
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder={t("admin.offices.searchPlaceholder")}
      />
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end", marginBottom: 12 }}>
        <SelectField<FilterStatus>
          value={filterStatus}
          onChange={setFilterStatus}
          options={[
            { value: "all", label: t("admin.offices.status.all") },
            { value: "active", label: t("admin.offices.status.active") },
            { value: "inactive", label: t("admin.offices.status.inactive") },
          ]}
        />
        <SmallIconButton
          icon="grid-outline"
          label={t("admin.offices.view.grid")}
          color={view === "grid" ? c.accent : c.muted}
          onPress={() => setView("grid")}
        />
        <SmallIconButton
          icon="list"
          label={t("admin.offices.view.list")}
          color={view === "list" ? c.accent : c.muted}
          onPress={() => setView("list")}
        />
      </View>
      <Txt size={12} weight="700" muted style={{ marginBottom: 12 }}>
        {filtered.length === 1
          ? t("admin.offices.countOne", { count: filtered.length })
          : t("admin.offices.count", { count: filtered.length })}
      </Txt>
    </View>
  );

  let body: React.ReactNode;
  if (loading && !data) {
    body = (
      <View style={{ padding: 16, gap: 12 }}>
        <Skeleton style={{ height: 40, width: 200 }} />
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} style={{ height: 100, borderRadius: 16 }} />
        ))}
      </View>
    );
  } else if (error && !data) {
    body = <ErrorState title={t("admin.offices.error.load")} message={error} onRetry={reload} />;
  } else {
    body = (
      <FlatList
        data={filtered}
        keyExtractor={(o) => o.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Empty
            icon="layers-outline"
            title={
              filtersActive
                ? t("admin.offices.empty.search", { query: search || "…" })
                : t("admin.offices.empty.none")
            }
            action={
              filtersActive ? undefined : (
                <Button
                  small
                  icon="add"
                  title={t("admin.offices.add")}
                  onPress={() => setCreateOpen(true)}
                />
              )
            }
          />
        }
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={c.accent} />
        }
      />
    );
  }

  return (
    <Screen pad={false}>
      {body}

      <Modal
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("admin.offices.create.title")}
        description={t("admin.offices.create.desc")}
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <Field
          label={t("admin.offices.create.name")}
          value={name}
          onChangeText={setName}
          placeholder={t("admin.offices.create.namePlaceholder")}
        />
        <Label>{t("admin.offices.create.type")}</Label>
        <OptionPills options={typePills} value={type} onChange={setType} />
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setCreateOpen(false)}
          submitLabel={
            creating ? t("admin.offices.create.creating") : t("admin.offices.create.submit")
          }
          busy={creating}
          disabled={!name.trim()}
          onSubmit={() => void create()}
        />
      </Modal>

      <Modal
        visible={!!actions}
        onClose={() => setActions(null)}
        title={actions?.name ?? ""}
        description={actions ? `${t("admin.offices.table.type")}: ${typeLabel(actions.type)}` : ""}
      >
        {actions ? (
          <View>
            <ActionItem
              icon="pencil"
              color={c.accent}
              label={t("admin.offices.action.edit")}
              onPress={() => {
                const o = actions;
                setActions(null);
                openEdit(o);
              }}
            />
            {actions.active ? (
              <ActionItem
                icon="power"
                label={t("admin.offices.action.deactivate")}
                onPress={() => {
                  const o = actions;
                  setActions(null);
                  openDeactivate(o);
                }}
              />
            ) : (
              <ActionItem
                icon="power"
                color={c.emerald}
                label={t("admin.offices.action.reactivate")}
                onPress={() => {
                  const o = actions;
                  setActions(null);
                  void reactivate(o);
                }}
              />
            )}
            <ActionItem
              icon="trash-outline"
              danger
              label={t("admin.offices.action.delete")}
              onPress={() => {
                const o = actions;
                setActions(null);
                setActionError(null);
                setDel(o);
              }}
            />
          </View>
        ) : null}
      </Modal>

      <Modal
        visible={!!edit}
        onClose={() => setEdit(null)}
        title={t("admin.offices.edit.title")}
        description={edit?.name ?? ""}
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <Field label={t("admin.offices.edit.name")} value={editName} onChangeText={setEditName} />
        <Label>{t("admin.offices.edit.type")}</Label>
        <OptionPills options={typePills} value={editType} onChange={setEditType} />
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setEdit(null)}
          submitLabel={t("admin.offices.edit.save")}
          icon="save-outline"
          busy={!!edit && busyId === edit.id}
          disabled={!editName.trim()}
          onSubmit={() => void saveEdit()}
        />
      </Modal>

      <ReasonSheet
        visible={!!deactivate}
        onClose={() => setDeactivate(null)}
        title={t("admin.offices.deactivate.title")}
        description={t("admin.offices.deactivate.desc", { name: deactivate?.name ?? "" })}
        reasons={REASON_KEYS.map((k) => t(k))}
        reasonLabel={t("admin.offices.deactivate.reason")}
        customPlaceholder={t("admin.offices.deactivate.reasonCustom")}
        noteLabel={t("admin.offices.deactivate.note")}
        notePlaceholder={t("admin.offices.deactivate.notePlaceholder")}
        submitLabel={t("admin.offices.deactivate.submit")}
        cancelLabel={t("common.cancel")}
        busy={!!deactivate && busyId === deactivate.id}
        error={deactivate ? actionError : null}
        onSubmit={(r, n) => void confirmDeactivate(r, n)}
      />

      <DeleteSheet
        visible={!!del}
        onClose={() => setDel(null)}
        title={t("admin.offices.delete.title")}
        description={t("admin.offices.delete.desc")}
        warning={t("admin.offices.delete.warning")}
        subject={del?.name ?? ""}
        extra={t("admin.offices.delete.warningTasks")}
        confirmLabel={t("admin.offices.delete.confirmLabel")}
        expected={del?.name ?? ""}
        submitLabel={t("admin.offices.delete.submit")}
        cancelLabel={t("common.cancel")}
        busy={!!del && busyId === del.id}
        error={del ? actionError : null}
        onSubmit={() => void confirmDelete()}
      />
    </Screen>
  );
}
