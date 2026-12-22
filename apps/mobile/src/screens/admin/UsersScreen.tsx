import React, { useCallback, useMemo, useState } from "react";
import { Alert, FlatList, RefreshControl, Share, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { usePrefs } from "../../prefs";
import type { TranslationKey } from "../../i18n/en";
import {
  Avatar,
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
import { useAuth } from "../../auth/AuthContext";
import { useLoad } from "../../lib/useLoad";
import { formatDate } from "../../lib/format";
import type { Role } from "../../api/types";
import type { MainStackParams } from "../../navigation/types";
import { AdminApi, type AdminInvite, type AdminUserRow } from "../../api/admin";
import {
  ActionItem,
  ChipRow,
  DangerBox,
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

const ROLES: Role[] = [
  "ADMINISTRATOR",
  "DEAN",
  "DEPUTY",
  "FACULTY_COORDINATOR",
  "LABS_COORDINATOR",
  "LAB_TECHNICIAN",
  "OFFICE_ADMIN",
];
const ROLE_LABEL: Record<Role, TranslationKey> = {
  ADMINISTRATOR: "role.administrator",
  DEAN: "role.dean",
  DEPUTY: "role.deputy",
  FACULTY_COORDINATOR: "role.facultyCoordinator",
  LABS_COORDINATOR: "role.labsCoordinator",
  LAB_TECHNICIAN: "role.labTechnician",
  OFFICE_ADMIN: "role.officeAdmin",
};
const DEACTIVATE_REASONS = [
  "Left the institution",
  "Policy violation",
  "Security concern",
  "Duplicate account",
  "Role no longer required",
];

type UserStatus = "active" | "locked" | "inactive";
type FilterStatus = "all" | UserStatus;

function statusOf(u: AdminUserRow): UserStatus {
  if (!u.active) return "inactive";
  if (u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now()) return "locked";
  return "active";
}
function minutesLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000));
}

interface UsersData {
  users: AdminUserRow[];
  invites: AdminInvite[];
  offices: { id: string; name: string }[];
}

export function UsersScreen() {
  const { t, palette: c } = usePrefs();
  const { user: me, refresh } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<MainStackParams>>();
  const isAdminRole = me?.role === "ADMINISTRATOR" || me?.role === "DEAN";
  const blocked = me?.twoFAStatus?.enforcement === "blocked";

  const { data, error, loading, refreshing, reload, silentReload, setData } =
    useLoad<UsersData>(async () => {
      const [users, offices] = await Promise.all([
        AdminApi.users(),
        AdminApi.officesActive().catch(() => []),
      ]);
      const invites = isAdminRole ? await AdminApi.invites().catch(() => []) : [];
      return { users, invites, offices };
    }, [isAdminRole]);

  const [tab, setTab] = useState<"users" | "invites">("users");
  const [search, setSearch] = useState("");
  const q = useDebounced(search).trim().toLowerCase();
  const [filter, setFilter] = useState<FilterStatus>("all");

  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("LAB_TECHNICIAN");
  const [officeId, setOfficeId] = useState("");
  const [inviting, setInviting] = useState(false);

  const [resetLink, setResetLink] = useState<{
    email: string;
    url: string;
    expiresAt: string;
  } | null>(null);
  const [actions, setActions] = useState<AdminUserRow | null>(null);
  const [edit, setEdit] = useState<AdminUserRow | null>(null);
  const [editRole, setEditRole] = useState<Role>("LAB_TECHNICIAN");
  const [editOffice, setEditOffice] = useState("");
  const [deactivate, setDeactivate] = useState<AdminUserRow | null>(null);
  const [del, setDel] = useState<AdminUserRow | null>(null);
  const [delConfirm, setDelConfirm] = useState("");
  const [revoke, setRevoke] = useState<AdminInvite | null>(null);

  const users = useMemo(() => data?.users ?? [], [data]);
  const invites = useMemo(() => data?.invites ?? [], [data]);
  const offices = useMemo(() => data?.offices ?? [], [data]);
  const officeMap = useMemo(() => new Map(offices.map((o) => [o.id, o.name])), [offices]);

  const stats = useMemo(
    () => ({
      total: users.length,
      active: users.filter((u) => statusOf(u) === "active").length,
      locked: users.filter((u) => statusOf(u) === "locked").length,
      admins: users.filter((u) => u.role === "ADMINISTRATOR" || u.role === "DEAN").length,
    }),
    [users],
  );
  const filtered = useMemo(
    () =>
      users.filter((u) => {
        const ms =
          !q ||
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q);
        return ms && (filter === "all" || statusOf(u) === filter);
      }),
    [users, q, filter],
  );

  const lastLogin = useCallback(
    (iso: string | null | undefined) => {
      if (!iso) return t("admin.users.time.never");
      const d = new Date(iso);
      const mins = Math.floor((Date.now() - d.getTime()) / 60000);
      if (mins < 1) return t("admin.users.time.justNow");
      if (mins < 60) return t("admin.users.time.minsAgo", { mins });
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return t("admin.users.time.hrsAgo", { hrs });
      const days = Math.floor(hrs / 24);
      if (days < 30) return t("admin.users.time.daysAgo", { days });
      return formatDate(iso);
    },
    [t],
  );

  const roleColor = (r: Role) =>
    r === "ADMINISTRATOR"
      ? c.red
      : r === "DEAN" || r === "DEPUTY"
        ? c.accent
        : r === "FACULTY_COORDINATOR"
          ? c.blue
          : r === "LABS_COORDINATOR"
            ? c.violet
            : c.emerald;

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

  async function sendInvite() {
    setInviting(true);
    setActionError(null);
    try {
      const r = await AdminApi.invite({
        email,
        role,
        officeId: officeId || undefined,
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      setNotice(
        r.token
          ? `Invite created. Share this token with ${email} (dev only): ${r.token}`
          : `Invitation sent to ${email}.`,
      );
      setEmail("");
      setFullName("");
      setPhone("");
      setOfficeId("");
      setInviteOpen(false);
      await silentReload();
    } catch (e) {
      setActionError(errText(e, "Invite failed"));
    } finally {
      setInviting(false);
    }
  }
  async function confirmRevoke() {
    if (!revoke) return;
    const inv = revoke;
    setBusyId(inv.id);
    setActionError(null);
    try {
      await AdminApi.revokeInvite(inv.id);
      setNotice(`Invitation for ${inv.email} revoked.`);
      setData((d) => (d ? { ...d, invites: d.invites.filter((x) => x.id !== inv.id) } : d));
      setRevoke(null);
    } catch (e) {
      setActionError(errText(e, "Failed to revoke invite"));
    } finally {
      setBusyId(null);
    }
  }
  function unlock(u: AdminUserRow) {
    Alert.alert(t("admin.users.unlock.confirm", { name: u.fullName }), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: "OK",
        onPress: () =>
          void run(
            u.id,
            () => AdminApi.unlockUser(u.id),
            `${u.fullName} unlocked.`,
            "Unlock failed",
          ),
      },
    ]);
  }
  async function genReset(u: AdminUserRow) {
    setBusyId(u.id);
    setActionError(null);
    try {
      const r = await AdminApi.resetLink(u.id);
      setResetLink({ email: u.email, url: r.resetUrl, expiresAt: r.expiresAt });
      setNotice(`Reset link generated for ${u.fullName}.`);
    } catch (e) {
      setActionError(errText(e, "Could not generate reset link"));
    } finally {
      setBusyId(null);
    }
  }
  const reactivate = (u: AdminUserRow) =>
    run(
      u.id,
      () => AdminApi.reactivateUser(u.id),
      `${u.fullName} reactivated.`,
      "Reactivate failed",
    );
  async function confirmDeactivate(reason: string, note: string) {
    if (!deactivate) return;
    const ok = await run(
      deactivate.id,
      () => AdminApi.deactivateUser(deactivate.id, reason, note || undefined),
      `${deactivate.fullName} deactivated (${reason}).`,
      "Deactivate failed",
    );
    if (ok) setDeactivate(null);
  }
  async function saveEdit() {
    if (!edit) return;
    const ok = await run(
      edit.id,
      () => AdminApi.updateUser(edit.id, { role: editRole, officeId: editOffice || null }),
      `${edit.fullName} updated.`,
      "Update failed",
    );
    if (ok) setEdit(null);
  }
  async function confirmDelete() {
    if (!del) return;
    if (delConfirm !== del.fullName) {
      setActionError("Typed name does not match.");
      return;
    }
    const ok = await run(
      del.id,
      () => AdminApi.deleteUser(del.id),
      `${del.fullName} deleted.`,
      "Delete failed",
    );
    if (ok) {
      setDel(null);
      setDelConfirm("");
    }
  }
  async function resend(u: AdminUserRow) {
    setBusyId(u.id);
    setActionError(null);
    try {
      const r = await AdminApi.resendInvite(u.id);
      setNotice(
        r.token
          ? `Invite resent. Share this token with ${u.email} (dev only): ${r.token}`
          : `Invitation resent to ${u.email}.`,
      );
    } catch (e) {
      setActionError(errText(e, "Resend failed"));
    } finally {
      setBusyId(null);
    }
  }
  async function impersonate(u: AdminUserRow) {
    setBusyId(u.id);
    setActionError(null);
    try {
      await AdminApi.impersonate(u.id);
      await refresh();
      nav.navigate("Board");
    } catch (e) {
      setActionError(errText(e, "Failed to start impersonation"));
    } finally {
      setBusyId(null);
    }
  }

  const anySheet = inviteOpen || !!edit || !!deactivate || !!del || !!revoke;

  const renderUser = ({ item: u }: { item: AdminUserRow }) => {
    const st = statusOf(u);
    const busy = busyId === u.id;
    return (
      <ListCard>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar name={u.fullName} size={40} />
          <View style={{ flex: 1 }}>
            <Txt weight="700" numberOfLines={1}>
              {u.fullName}
            </Txt>
            <Txt size={12} muted numberOfLines={1}>
              {u.email}
            </Txt>
          </View>
          {st === "locked" ? (
            <SmallIconButton
              icon="lock-closed-outline"
              label="Unlock account"
              disabled={busy}
              color={c.amber}
              onPress={() => unlock(u)}
            />
          ) : null}
          {st === "active" ? (
            <SmallIconButton
              icon="key-outline"
              label="Generate reset link"
              disabled={busy || blocked}
              onPress={() => void genReset(u)}
            />
          ) : null}
          {st === "inactive" ? (
            <SmallIconButton
              icon="send-outline"
              label="Resend invitation"
              disabled={busy}
              onPress={() => void resend(u)}
            />
          ) : null}
          <SmallIconButton
            icon="ellipsis-horizontal"
            label="More actions"
            disabled={busy}
            onPress={() => setActions(u)}
          />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          <StatusPill tone="off" icon="shield-outline" label={t(ROLE_LABEL[u.role])} />
          {st === "active" ? <StatusPill tone="ok" label={t("admin.users.stats.active")} /> : null}
          {st === "locked" && u.lockedUntil ? (
            <StatusPill
              tone="bad"
              icon="lock-closed"
              label={t("admin.users.status.lockedTime", { mins: minutesLeft(u.lockedUntil) })}
            />
          ) : null}
          {st === "inactive" ? (
            <StatusPill tone="off" label={t("admin.users.status.deactivated")} />
          ) : null}
        </View>
        <View style={{ marginTop: 10, gap: 2 }}>
          <Txt size={12} muted>
            {t("admin.users.table.office")}: {u.officeId ? (officeMap.get(u.officeId) ?? "—") : "—"}
          </Txt>
          <Txt size={12} muted>
            {t("admin.users.table.lastLogin")}: {lastLogin(u.lastLoginAt)}
          </Txt>
        </View>
        <View
          style={{
            position: "absolute",
            start: 0,
            top: 16,
            bottom: 16,
            width: 3,
            borderRadius: 2,
            backgroundColor: roleColor(u.role),
          }}
        />
      </ListCard>
    );
  };

  const renderInvite = ({ item: inv }: { item: AdminInvite }) => (
    <ListCard>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Txt weight="700">{inv.fullName || inv.email.split("@")[0]}</Txt>
          <Txt size={12} muted>
            {inv.email}
          </Txt>
        </View>
        <SmallIconButton
          icon="trash-outline"
          label="Revoke Invite"
          color={c.red}
          disabled={busyId === inv.id || blocked}
          onPress={() => {
            setActionError(null);
            setRevoke(inv);
          }}
        />
      </View>
      <View style={{ marginTop: 12, gap: 8 }}>
        <StatusPill tone="off" icon="shield-outline" label={t(ROLE_LABEL[inv.role])} />
        <Txt size={12} muted>
          Office: {inv.officeId ? (officeMap.get(inv.officeId) ?? "—") : "—"}
        </Txt>
        <Txt size={12} muted>
          Invited By: {inv.invitedBy?.fullName ?? "Unknown"}
        </Txt>
        <Txt size={12} muted>
          Expires: {formatDate(inv.expiresAt)}
        </Txt>
      </View>
    </ListCard>
  );

  const header = (
    <View>
      <PageHeader
        eyebrow="Administration"
        title={t("admin.users.title")}
        subtitle={t("admin.users.subtitle")}
        action={
          <Button
            small
            icon="person-add-outline"
            title={t("admin.users.invite")}
            disabled={blocked}
            onPress={() => {
              setActionError(null);
              setInviteOpen(true);
            }}
          />
        }
      />
      {blocked ? (
        <Banner tone="danger">
          High-risk actions disabled. Enable two-factor authentication in Profile → Security to
          invite users, change roles, reset passwords, deactivate, or delete accounts.
        </Banner>
      ) : null}
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      {actionError && !anySheet ? <Banner tone="danger">{actionError}</Banner> : null}
      <StatGrid
        items={[
          {
            icon: "people-outline",
            label: t("admin.users.stats.total"),
            value: stats.total,
            color: c.primary,
          },
          {
            icon: "person-circle-outline",
            label: t("admin.users.stats.active"),
            value: stats.active,
            color: c.emerald,
          },
          {
            icon: "lock-closed-outline",
            label: t("admin.users.stats.locked"),
            value: stats.locked,
            color: c.red,
          },
          {
            icon: "shield-outline",
            label: t("admin.users.stats.admins"),
            value: stats.admins,
            color: c.accent,
          },
        ]}
      />
      <ChipRow>
        <Chip label="Active Users" active={tab === "users"} onPress={() => setTab("users")} />
        <Chip
          label={`Pending Invites${invites.length > 0 ? ` (${invites.length})` : ""}`}
          active={tab === "invites"}
          onPress={() => setTab("invites")}
        />
      </ChipRow>
      {tab === "users" ? (
        <View>
          <ChipRow>
            {(["all", "active", "locked", "inactive"] as FilterStatus[]).map((f) => (
              <Chip
                key={f}
                label={t(`admin.users.filter.${f}` as TranslationKey)}
                active={filter === f}
                onPress={() => setFilter(f)}
              />
            ))}
          </ChipRow>
          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder={t("admin.users.searchPlaceholder")}
          />
        </View>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (loading && !data) {
    body = (
      <View style={{ padding: 16, gap: 12 }}>
        <Skeleton style={{ height: 40, width: 200 }} />
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} style={{ height: 110, borderRadius: 16 }} />
        ))}
      </View>
    );
  } else if (error && !data) {
    body = <ErrorState title={t("error.generic")} message={error} onRetry={reload} />;
  } else if (tab === "users") {
    body = (
      <FlatList
        data={filtered}
        keyExtractor={(u) => u.id}
        renderItem={renderUser}
        ListHeaderComponent={header}
        ListEmptyComponent={<Empty icon="people-outline" title={t("admin.users.table.empty")} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={c.accent} />
        }
      />
    );
  } else {
    body = (
      <FlatList
        data={invites}
        keyExtractor={(i) => i.id}
        renderItem={renderInvite}
        ListHeaderComponent={header}
        ListEmptyComponent={<Empty icon="mail-outline" title="No pending invites." />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={c.accent} />
        }
      />
    );
  }

  const roleOptions = ROLES.map((r) => ({ value: r, label: t(ROLE_LABEL[r]) }));
  const officeOptions = [
    { value: "", label: t("admin.users.invite.noOffice") },
    ...offices.map((o) => ({ value: o.id, label: o.name })),
  ];
  const canImpersonate =
    !!actions &&
    !!me &&
    isAdminRole &&
    actions.active &&
    actions.id !== me.id &&
    actions.role !== "ADMINISTRATOR" &&
    actions.role !== "DEAN";

  return (
    <Screen pad={false}>
      {body}

      <Modal
        visible={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t("admin.users.invite.title")}
        description={t("admin.users.invite.desc")}
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <Field
          label={`${t("admin.users.invite.email")} *`}
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          placeholder="name@cecit.edu.so"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label="Full Name"
          icon="person-outline"
          value={fullName}
          onChangeText={setFullName}
          placeholder="John Doe"
        />
        <Field
          label="Phone Number"
          icon="call-outline"
          value={phone}
          onChangeText={setPhone}
          placeholder="+252 63 000 0000"
          keyboardType="phone-pad"
        />
        <View style={{ marginBottom: 16 }}>
          <SelectField<Role>
            label={t("admin.users.invite.role")}
            value={role}
            onChange={setRole}
            options={roleOptions}
          />
        </View>
        <View style={{ marginBottom: 16 }}>
          <SelectField<string>
            label={t("admin.users.invite.office")}
            value={officeId}
            onChange={setOfficeId}
            options={officeOptions}
          />
        </View>
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setInviteOpen(false)}
          submitLabel={inviting ? t("admin.users.invite.sending") : t("admin.users.invite.submit")}
          busy={inviting}
          disabled={!email.trim()}
          onSubmit={() => void sendInvite()}
        />
      </Modal>

      <Modal
        visible={!!revoke}
        onClose={() => setRevoke(null)}
        title="Revoke Invitation"
        description="Are you sure you want to revoke this invitation?"
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <DangerBox warning="This will prevent them from joining:" subject={revoke?.email ?? ""} />
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setRevoke(null)}
          submitLabel="Revoke"
          icon="trash-outline"
          danger
          busy={!!revoke && busyId === revoke.id}
          onSubmit={() => void confirmRevoke()}
        />
      </Modal>

      <Modal
        visible={!!resetLink}
        onClose={() => setResetLink(null)}
        title={t("admin.users.reset.title")}
        description={t("admin.users.reset.desc", {
          email: resetLink?.email ?? "",
          mins: resetLink ? minutesLeft(resetLink.expiresAt) : 0,
        })}
      >
        {resetLink ? (
          <View>
            <View
              style={{
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.app,
                borderRadius: 12,
                padding: 12,
                marginBottom: 12,
              }}
            >
              <Txt size={12} selectable style={{ fontFamily: undefined }}>
                {resetLink.url}
              </Txt>
            </View>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Button
                small
                variant="secondary"
                icon="copy-outline"
                title={t("admin.users.reset.copy")}
                style={{ flex: 1 }}
                onPress={() => void Share.share({ message: resetLink.url })}
              />
              <Button
                small
                title={t("admin.users.reset.done")}
                style={{ flex: 1 }}
                onPress={() => setResetLink(null)}
              />
            </View>
          </View>
        ) : null}
      </Modal>

      <Modal
        visible={!!actions}
        onClose={() => setActions(null)}
        title={actions?.fullName ?? ""}
        description={actions?.email ?? ""}
      >
        {actions ? (
          <View>
            <ActionItem
              icon="pencil"
              color={c.accent}
              label="Edit user details"
              disabled={blocked}
              onPress={() => {
                const u = actions;
                setActions(null);
                setActionError(null);
                setEdit(u);
                setEditRole(u.role);
                setEditOffice(u.officeId ?? "");
              }}
            />
            {actions.active ? (
              <ActionItem
                icon="key-outline"
                color={c.accent}
                label="Generate reset link"
                disabled={blocked}
                onPress={() => {
                  const u = actions;
                  setActions(null);
                  void genReset(u);
                }}
              />
            ) : (
              <ActionItem
                icon="send-outline"
                color={c.blue}
                label="Resend invitation"
                onPress={() => {
                  const u = actions;
                  setActions(null);
                  void resend(u);
                }}
              />
            )}
            {statusOf(actions) === "locked" ? (
              <ActionItem
                icon="lock-closed-outline"
                color={c.amber}
                label="Unlock account"
                onPress={() => {
                  const u = actions;
                  setActions(null);
                  unlock(u);
                }}
              />
            ) : null}
            {canImpersonate ? (
              <ActionItem
                icon="swap-horizontal-outline"
                label="Impersonate user"
                disabled={blocked}
                onPress={() => {
                  const u = actions;
                  setActions(null);
                  void impersonate(u);
                }}
              />
            ) : null}
            {actions.active ? (
              <ActionItem
                icon="person-remove-outline"
                label="Deactivate user"
                disabled={blocked}
                onPress={() => {
                  const u = actions;
                  setActions(null);
                  setActionError(null);
                  setDeactivate(u);
                }}
              />
            ) : (
              <ActionItem
                icon="person-add-outline"
                color={c.emerald}
                label="Reactivate user"
                disabled={blocked}
                onPress={() => {
                  const u = actions;
                  setActions(null);
                  void reactivate(u);
                }}
              />
            )}
            <ActionItem
              icon="trash-outline"
              danger
              label="Delete user"
              disabled={blocked}
              onPress={() => {
                const u = actions;
                setActions(null);
                setActionError(null);
                setDelConfirm("");
                setDel(u);
              }}
            />
          </View>
        ) : null}
      </Modal>

      <Modal
        visible={!!edit}
        onClose={() => setEdit(null)}
        title="Edit user"
        description={edit?.email ?? ""}
      >
        {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
        <View style={{ marginBottom: 16 }}>
          <SelectField<Role>
            label="Role"
            value={editRole}
            onChange={setEditRole}
            options={roleOptions}
          />
        </View>
        <View style={{ marginBottom: 16 }}>
          <SelectField<string>
            label="Office"
            value={editOffice}
            onChange={setEditOffice}
            options={[
              { value: "", label: "No office" },
              ...offices.map((o) => ({ value: o.id, label: o.name })),
            ]}
          />
        </View>
        <FormButtons
          cancelLabel={t("common.cancel")}
          onCancel={() => setEdit(null)}
          submitLabel="Save changes"
          icon="save-outline"
          busy={!!edit && busyId === edit.id}
          onSubmit={() => void saveEdit()}
        />
      </Modal>

      <ReasonSheet
        visible={!!deactivate}
        onClose={() => setDeactivate(null)}
        title="Deactivate user"
        description={`This will prevent ${deactivate?.fullName ?? ""} from signing in. A reason is required.`}
        reasons={DEACTIVATE_REASONS}
        reasonLabel="Reason"
        customPlaceholder="Or type a custom reason…"
        noteLabel="Additional note (optional)"
        notePlaceholder="Any additional context for the audit log…"
        submitLabel="Deactivate"
        cancelLabel={t("common.cancel")}
        busy={!!deactivate && busyId === deactivate.id}
        error={deactivate ? actionError : null}
        onSubmit={(r, n) => void confirmDeactivate(r, n)}
      />

      <Modal
        visible={!!del}
        onClose={() => setDel(null)}
        title="Delete user"
        description="This action cannot be undone."
      >
        {del ? (
          <View>
            {actionError ? <Banner tone="danger">{actionError}</Banner> : null}
            <DangerBox
              warning="This will permanently delete:"
              subject={`${del.fullName} (${del.email})`}
            />
            <Label>Type the full name to confirm</Label>
            <Field
              value={delConfirm}
              onChangeText={setDelConfirm}
              placeholder={del.fullName}
              autoCapitalize="none"
            />
            <FormButtons
              cancelLabel={t("common.cancel")}
              onCancel={() => setDel(null)}
              submitLabel="Delete permanently"
              icon="trash-outline"
              danger
              busy={busyId === del.id}
              disabled={delConfirm !== del.fullName}
              onSubmit={() => void confirmDelete()}
            />
          </View>
        ) : null}
      </Modal>
    </Screen>
  );
}
