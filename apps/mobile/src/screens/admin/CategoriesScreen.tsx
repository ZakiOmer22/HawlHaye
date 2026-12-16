import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { usePrefs } from "../../prefs";
import type { TranslationKey } from "../../i18n/en";
import { alpha } from "../../theme";
import {
  Banner,
  Button,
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
import { AdminApi, type AdminCategory } from "../../api/admin";
import {
  ActionItem,
  DeleteSheet,
  FormButtons,
  Label,
  ListCard,
  PageHeader,
  ReasonSheet,
  SearchBar,
  SmallIconButton,
  StatGrid,
  StatusPill,
  errText,
  useDebounced,
} from "./shared";

type FilterStatus = "all" | "active" | "inactive";

const PRESET_COLORS = [
  "#e8bc69",
  "#3b82f6",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#06b6d4",
];
const DEFAULT_COLOR = "#e8bc69";
const HEX = /^#[0-9A-Fa-f]{6}$/;
const REASON_KEYS: TranslationKey[] = [
  "admin.categories.reason.duplicate",
  "admin.categories.reason.unused",
  "admin.categories.reason.consolidated",
  "admin.categories.reason.deprecated",
  "admin.categories.reason.wrongColor",
];

function ColorPicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const { palette: c, t } = usePrefs();
  const valid = HEX.test(value);
  return (
    <View style={{ marginBottom: 16 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        {PRESET_COLORS.map((p) => {
          const on = value.toLowerCase() === p.toLowerCase();
          return (
            <Pressable
              key={p}
              onPress={() => onChange(p)}
              accessibilityLabel={p}
              accessibilityState={{ selected: on }}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: p,
                borderWidth: 2,
                borderColor: on ? c.primary : c.border,
              }}
            />
          );
        })}
      </View>
      <Field
        value={value}
        onChangeText={onChange}
        maxLength={7}
        autoCapitalize="none"
        autoCorrect={false}
        mono
        error={valid ? null : t("admin.categories.error.invalidColor")}
        hint={t("admin.categories.create.colorHint")}
        style={{ marginBottom: 0 }}
      />
    </View>
  );
}

function PreviewPill({ label, color }: { label: string; color: string }) {
  const { palette: c, t } = usePrefs();
  const safe = HEX.test(color) ? color : c.muted;
  return (
    <View style={{ marginBottom: 16 }}>
      <Label>{t("admin.categories.create.preview")}</Label>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          alignSelf: "flex-start",
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 999,
          backgroundColor: alpha(safe, 0.12),
          borderWidth: 1,
          borderColor: alpha(safe, 0.35),
        }}
      >
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: safe }} />
        <Txt size={14} weight="700" numberOfLines={1}>
          {label || t("admin.categories.create.previewPlaceholder")}
        </Txt>
      </View>
    </View>
  );
}

export function CategoriesScreen() {
  const { t, palette: c } = usePrefs();
  const { data, error, loading, refreshing, reload, silentReload } = useLoad(
    () => AdminApi.categories(),
    [],
  );

  const [search, setSearch] = useState("");
  const q = useDebounced(search).trim().toLowerCase();
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");
  const [view, setView] = useState<"grid" | "list">("grid");

  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [creating, setCreating] = useState(false);

  const [actions, setActions] = useState<AdminCategory | null>(null);
  const [edit, setEdit] = useState<AdminCategory | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState(DEFAULT_COLOR);
  const [deactivate, setDeactivate] = useState<AdminCategory | null>(null);
  const [del, setDel] = useState<AdminCategory | null>(null);

  const cats = useMemo(() => data ?? [], [data]);
  const stats = useMemo(() => {
    const colors = new Set(cats.filter((x) => x.color).map((x) => (x.color ?? "").toLowerCase()));
    return {
      total: cats.length,
      active: cats.filter((x) => x.active).length,
      inactive: cats.filter((x) => !x.active).length,
      colors: colors.size,
    };
  }, [cats]);
  const filtered = useMemo(
    () =>
      cats.filter((x) => {
        const s =
          !q || x.name.toLowerCase().includes(q) || (x.color ?? "").toLowerCase().includes(q);
        const st =
          filterStatus === "all" ||
          (filterStatus === "active" && x.active) ||
          (filterStatus === "inactive" && !x.active);
        return s && st;
      }),
    [cats, q, filterStatus],
  );
  const filtersActive = q !== "" || filterStatus !== "all";

  const nameExists = (n: string, excludeId?: string) => {
    const tr = n.trim().toLowerCase();
    return cats.some((x) => x.id !== excludeId && x.name.trim().toLowerCase() === tr);
  };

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
    const trimmed = name.trim();
    if (nameExists(trimmed)) {
      setActionError(t("admin.categories.error.duplicate"));
      return;
    }
    if (!HEX.test(color)) {
      setActionError(t("admin.categories.error.invalidColor"));
      return;
    }
    setCreating(true);
    setActionError(null);
    try {
      await AdminApi.createCategory({ name: trimmed, color });
      setNotice(t("admin.categories.announce.created", { name: trimmed }));
      setName("");
      setColor(DEFAULT_COLOR);
      setCreateOpen(false);
      await silentReload();
    } catch (e) {
      setActionError(errText(e, t("admin.categories.error.create")));
    } finally {
      setCreating(false);
    }
  }
  const reactivate = (x: AdminCategory) =>
    run(
      x.id,
      () => AdminApi.updateCategory(x.id, { active: true }),
      t("admin.categories.announce.reactivated", { name: x.name }),
      t("admin.categories.error.reactivate"),
    );
  async function saveEdit() {
    if (!edit) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setActionError(t("admin.categories.error.nameRequired"));
      return;
    }
    if (nameExists(trimmed, edit.id)) {
      setActionError(t("admin.categories.error.duplicate"));
      return;
    }
    if (!HEX.test(editColor)) {
      setActionError(t("admin.categories.error.invalidColor"));
      return;
    }
    const ok = await run(
      edit.id,
      () => AdminApi.updateCategory(edit.id, { name: trimmed, color: editColor }),
      t("admin.categories.announce.updated", { name: edit.name }),
      t("admin.categories.error.update"),
    );
    if (ok) setEdit(null);
  }
  async function confirmDeactivate(reason: string, note: string) {
    if (!deactivate) return;
    const ok = await run(
      deactivate.id,
      () => AdminApi.deactivateCategory(deactivate.id, reason, note || undefined),
      t("admin.categories.announce.deactivated", { name: deactivate.name, reason }),
      t("admin.categories.error.deactivate"),
    );
    if (ok) setDeactivate(null);
  }
  async function confirmDelete() {
    if (!del) return;
    const ok = await run(
      del.id,
      () => AdminApi.deleteCategory(del.id),
      t("admin.categories.announce.deleted", { name: del.name }),
      t("admin.categories.error.delete"),
    );
    if (ok) setDel(null);
  }
  function openEdit(x: AdminCategory) {
    setActionError(null);
    setEdit(x);
    setEditName(x.name);
    setEditColor(x.color || DEFAULT_COLOR);
  }
  function openDeactivate(x: AdminCategory) {
    setActionError(null);
    setDeactivate(x);
  }

  const renderItem = ({ item: x }: { item: AdminCategory }) => {
    const busy = busyId === x.id;
    const col = x.color || c.muted;
    const title = (
      <Txt
        size={16}
        weight="800"
        color={x.active ? c.primary : c.muted}
        style={x.active ? undefined : { textDecorationLine: "line-through" }}
        numberOfLines={2}
      >
        {x.name}
      </Txt>
    );
    const status = (
      <StatusPill
        tone={x.active ? "ok" : "bad"}
        icon={x.active ? undefined : "ban"}
        label={
          x.active ? t("admin.categories.status.active") : t("admin.categories.status.inactive")
        }
      />
    );
    const hex = (
      <Txt size={10} weight="700" tracking={0.05} upper muted>
        {x.color || t("admin.categories.noColor")}
      </Txt>
    );
    const toggle = () => (x.active ? openDeactivate(x) : void reactivate(x));
    if (view === "list")
      return (
        <ListCard style={{ padding: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: col }} />
            <View style={{ flex: 1, gap: 6 }}>
              {title}
              <View
                style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}
              >
                {hex}
                {status}
              </View>
            </View>
            <SmallIconButton
              icon={x.active ? "ban" : "checkmark-circle-outline"}
              label={
                x.active
                  ? t("admin.categories.action.deactivate")
                  : t("admin.categories.action.reactivate")
              }
              disabled={busy}
              onPress={toggle}
            />
            <SmallIconButton
              icon="ellipsis-horizontal"
              label={t("admin.categories.action.more")}
              disabled={busy}
              onPress={() => setActions(x)}
            />
          </View>
        </ListCard>
      );
    return (
      <ListCard>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: col }} />
          <View style={{ flex: 1, gap: 4 }}>
            {title}
            {hex}
          </View>
          <SmallIconButton
            icon="ellipsis-horizontal"
            label={t("admin.categories.action.more")}
            disabled={busy}
            onPress={() => setActions(x)}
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
            variant={x.active ? "secondary" : "primary"}
            icon={x.active ? "ban" : "checkmark-circle-outline"}
            busy={busy}
            title={
              x.active
                ? t("admin.categories.action.deactivate")
                : t("admin.categories.action.reactivate")
            }
            onPress={toggle}
          />
        </View>
      </ListCard>
    );
  };

  const header = (
    <View>
      <PageHeader
        eyebrow={t("nav.categories")}
        title={t("admin.categories.title")}
        subtitle={t("admin.categories.subtitle")}
        action={
          <Button
            title={t("admin.categories.add")}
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
            label: t("admin.categories.stats.total"),
            value: stats.total,
            color: c.primary,
          },
          {
            icon: "checkmark-circle-outline",
            label: t("admin.categories.stats.active"),
            value: stats.active,
            color: c.emerald,
          },
          {
            icon: "ban",
            label: t("admin.categories.stats.inactive"),
            value: stats.inactive,
            color: c.red,
          },
          {
            icon: "color-palette-outline",
            label: t("admin.categories.stats.colors"),
            value: stats.colors,
            color: c.accent,
          },
        ]}
      />
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder={t("admin.categories.searchPlaceholder")}
      />
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end", marginBottom: 12 }}>
        <SelectField<FilterStatus>
          value={filterStatus}
          onChange={setFilterStatus}
          options={[
            { value: "all", label: t("admin.categories.status.all") },
            { value: "active", label: t("admin.categories.status.active") },
            { value: "inactive", label: t("admin.categories.status.inactive") },
          ]}
        />
        <SmallIconButton
          icon="grid-outline"
          label={t("admin.categories.view.grid")}
          color={view === "grid" ? c.accent : c.muted}
          onPress={() => setView("grid")}
        />
        <SmallIconButton
          icon="list"
          label={t("admin.categories.view.list")}
          color={view === "list" ? c.accent : c.muted}
          onPress={() => setView("list")}
        />
      </View>
      <Txt size={12} weight="700" muted style={{ marginBottom: 12 }}>
        {filtered.length === 1
          ? t("admin.categories.countOne", { count: filtered.length })
          : t("admin.categories.count", { count: filtered.length })}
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
    body = <ErrorState title={t("admin.categories.error.load")} message={error} onRetry={reload} />;
  } else {
    body = (
      <FlatList
        data={filtered}
        keyExtractor={(x) => x.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Empty
            icon="pricetag-outline"
            title={
              filtersActive
                ? t("admin.categories.empty.search", { query: search || "…" })
                : t("admin.categories.empty.none")
            }
            action={
              filtersActive ? undefined : (
                <Button
                  small
                  icon="add"
                  title={t("admin.categories.add")}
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
        title={t("admin.categories.create.title")}
        description={t("admin.categories.create.desc")}
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <Field
          label={t("admin.categories.create.name")}
          value={name}
          onChangeText={setName}
          placeholder={t("admin.categories.create.namePlaceholder")}
        />
        <ColorPicker label={t("admin.categories.create.color")} value={color} onChange={setColor} />
        <PreviewPill label={name} color={color} />
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setCreateOpen(false)}
          submitLabel={
            creating ? t("admin.categories.create.creating") : t("admin.categories.create.submit")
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
        description={actions?.color ?? t("admin.categories.noColor")}
      >
        {actions ? (
          <View>
            <ActionItem
              icon="pencil"
              color={c.accent}
              label={t("admin.categories.action.edit")}
              onPress={() => {
                const x = actions;
                setActions(null);
                openEdit(x);
              }}
            />
            {actions.active ? (
              <ActionItem
                icon="power"
                label={t("admin.categories.action.deactivate")}
                onPress={() => {
                  const x = actions;
                  setActions(null);
                  openDeactivate(x);
                }}
              />
            ) : (
              <ActionItem
                icon="power"
                color={c.emerald}
                label={t("admin.categories.action.reactivate")}
                onPress={() => {
                  const x = actions;
                  setActions(null);
                  void reactivate(x);
                }}
              />
            )}
            <ActionItem
              icon="trash-outline"
              danger
              label={t("admin.categories.action.delete")}
              onPress={() => {
                const x = actions;
                setActions(null);
                setActionError(null);
                setDel(x);
              }}
            />
          </View>
        ) : null}
      </Modal>

      <Modal
        visible={!!edit}
        onClose={() => setEdit(null)}
        title={t("admin.categories.edit.title")}
        description={edit?.name ?? ""}
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <Field
          label={t("admin.categories.edit.name")}
          value={editName}
          onChangeText={setEditName}
        />
        <ColorPicker
          label={t("admin.categories.edit.color")}
          value={editColor}
          onChange={setEditColor}
        />
        <PreviewPill label={editName} color={editColor} />
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setEdit(null)}
          submitLabel={t("admin.categories.edit.save")}
          icon="save-outline"
          busy={!!edit && busyId === edit.id}
          disabled={!editName.trim()}
          onSubmit={() => void saveEdit()}
        />
      </Modal>

      <ReasonSheet
        visible={!!deactivate}
        onClose={() => setDeactivate(null)}
        title={t("admin.categories.deactivate.title")}
        description={t("admin.categories.deactivate.desc", { name: deactivate?.name ?? "" })}
        reasons={REASON_KEYS.map((k) => t(k))}
        reasonLabel={t("admin.categories.deactivate.reason")}
        customPlaceholder={t("admin.categories.deactivate.reasonCustom")}
        noteLabel={t("admin.categories.deactivate.note")}
        notePlaceholder={t("admin.categories.deactivate.notePlaceholder")}
        submitLabel={t("admin.categories.deactivate.submit")}
        cancelLabel={t("common.cancel")}
        busy={!!deactivate && busyId === deactivate.id}
        error={deactivate ? actionError : null}
        onSubmit={(r, n) => void confirmDeactivate(r, n)}
      />

      <DeleteSheet
        visible={!!del}
        onClose={() => setDel(null)}
        title={t("admin.categories.delete.title")}
        description={t("admin.categories.delete.desc")}
        warning={t("admin.categories.delete.warning")}
        subject={del?.name ?? ""}
        extra={t("admin.categories.delete.warningTasks")}
        confirmLabel={t("admin.categories.delete.confirmLabel")}
        expected={del?.name ?? ""}
        submitLabel={t("admin.categories.delete.submit")}
        cancelLabel={t("common.cancel")}
        busy={!!del && busyId === del.id}
        error={del ? actionError : null}
        onSubmit={() => void confirmDelete()}
      />
    </Screen>
  );
}
