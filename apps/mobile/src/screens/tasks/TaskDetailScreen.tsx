import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { Api } from "../../api/endpoints";
import { assignableUsers, taskAttachments, taskById, type AssignableUser } from "../../api/tasks";
import type { Comment, Task, TaskEvent, TaskStatus } from "../../api/types";
import type { MainStackParams } from "../../navigation/types";
import { useAuth } from "../../auth/AuthContext";
import {
  Avatar,
  Button,
  Card,
  ErrorState,
  Modal,
  Screen,
  Skeleton,
  Spinner,
  Txt,
} from "../../components/ui";
import {
  ModalButtons,
  ReasonModal,
  STATUS_KEY,
  StatusBadge,
  UserCombobox,
} from "../../components/TaskUI";
import { useLoad } from "../../lib/useLoad";
import { formatDate, formatDateTime, isOverdue } from "../../lib/format";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import type { TranslationKey } from "../../i18n";
import { AttachmentViewer, type ViewerAttachment } from "./AttachmentViewer";
import { AlertLine, useErrText, useNav } from "./common";

type Tab = "details" | "activity" | "comments";
type TaskWithActions = Task & { allowedActions?: TaskStatus[] };

interface Action {
  to: TaskStatus;
  labelKey: TranslationKey;
  needsReason: boolean;
  isDanger: boolean;
}

interface Loaded {
  task: TaskWithActions;
  events: TaskEvent[];
  comments: Comment[];
  attachments: Awaited<ReturnType<typeof taskAttachments>>;
}

function fileTag(mime: string): { label: string; color: string } {
  if (mime.includes("pdf")) return { label: "PDF", color: "#EF4444" };
  if (mime.includes("image")) return { label: "IMG", color: "#3B82F6" };
  if (mime.includes("word")) return { label: "DOC", color: "#2563EB" };
  if (mime.includes("excel")) return { label: "XLS", color: "#22C55E" };
  return { label: "FILE", color: "#94A3B8" };
}

function Label({ children }: { children: string }) {
  return (
    <Txt size={10} weight="700" tracking={0.08} upper muted style={{ marginBottom: 4 }}>
      {children}
    </Txt>
  );
}

export function TaskDetailScreen() {
  const { id } = useRoute<RouteProp<MainStackParams, "TaskDetail">>().params;
  const { t, palette: c } = usePrefs();
  const { user } = useAuth();
  const nav = useNav();
  const errText = useErrText();

  const { data, error, loading, refreshing, reload, silentReload } = useLoad<Loaded>(async () => {
    const [task, events, comments, attachments] = await Promise.all([
      taskById(id),
      Api.events(id),
      Api.comments(id),
      taskAttachments(id),
    ]);
    return { task, events, comments, attachments };
  }, [id]);

  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("details");
  const [comment, setComment] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pendingMove, setPendingMove] = useState<{ to: TaskStatus; label: string } | null>(null);
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingAttachment, setDeletingAttachment] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ open: boolean; index: number }>({ open: false, index: 0 });

  // Silent polling every 15s (same as the web page).
  useEffect(() => {
    const timer = setInterval(() => void silentReload(), 15000);
    return () => clearInterval(timer);
  }, [silentReload]);

  const task = data?.task ?? null;

  const actions = useMemo<Action[]>(() => {
    if (!task || !user) return [];
    const isLeadership = user.role === "DEAN" || user.role === "DEPUTY";
    const isOwner = task.ownerId === user.id;
    const out: Action[] = [];
    if (task.status === "ASSIGNED" && (isOwner || isLeadership))
      out.push({
        to: "IN_PROGRESS",
        labelKey: "task.action.start",
        needsReason: false,
        isDanger: false,
      });
    if (task.status === "IN_PROGRESS" && (isOwner || isLeadership)) {
      out.push({
        to: "REVIEW",
        labelKey: "task.action.submit",
        needsReason: false,
        isDanger: false,
      });
      out.push({ to: "BLOCKED", labelKey: "task.action.block", needsReason: true, isDanger: true });
    }
    if (task.status === "BLOCKED" && (isOwner || isLeadership))
      out.push({
        to: "IN_PROGRESS",
        labelKey: "task.action.unblock",
        needsReason: false,
        isDanger: false,
      });
    if (task.status === "REVIEW" && isLeadership) {
      out.push({
        to: "COMPLETED",
        labelKey: "task.action.approve",
        needsReason: false,
        isDanger: false,
      });
      out.push({
        to: "IN_PROGRESS",
        labelKey: "task.action.return",
        needsReason: true,
        isDanger: true,
      });
    }
    return out;
  }, [task, user]);

  const transition = useCallback(
    async (to: TaskStatus, reason?: string) => {
      setBusy(true);
      setActionError(null);
      try {
        await Api.transition(id, to, reason?.trim() || undefined);
        setPendingMove(null);
        await silentReload();
      } catch (e) {
        setActionError(errText(e, "Transition failed"));
      } finally {
        setBusy(false);
      }
    },
    [id, silentReload, errText],
  );

  async function postComment() {
    if (!comment.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      await Api.addComment(id, comment);
      setComment("");
      await silentReload();
    } catch (e) {
      setActionError(errText(e, "Comment failed"));
    } finally {
      setBusy(false);
    }
  }

  async function pickAndUpload() {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setUploading(true);
    setActionError(null);
    try {
      await Api.upload(id, {
        uri: a.uri,
        name: a.name,
        type: a.mimeType ?? "application/octet-stream",
      });
      await silentReload();
    } catch (e) {
      setActionError(errText(e, "File upload failed"));
    } finally {
      setUploading(false);
    }
  }

  async function download(attachmentId: string) {
    try {
      const r = await Api.signedUrl(id, attachmentId);
      await WebBrowser.openBrowserAsync(r.url);
    } catch (e) {
      setActionError(errText(e, "Download failed"));
    }
  }

  function confirmDeleteAttachment(attachmentId: string) {
    Alert.alert("Delete attachment", "Are you sure you want to delete this attachment?", [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          setDeletingAttachment(attachmentId);
          Api.deleteAttachment(id, attachmentId)
            .then(() => silentReload())
            .catch((e: unknown) => setActionError(errText(e, "Failed to delete attachment")))
            .finally(() => setDeletingAttachment(null));
        },
      },
    ]);
  }

  async function deleteTask() {
    setDeleting(true);
    try {
      await Api.deleteTask(id);
      setDeleteOpen(false);
      nav.navigate("Board");
    } catch (e) {
      setActionError(errText(e, "Failed to delete task"));
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  if (error && !data)
    return (
      <Screen pad={false}>
        <ErrorState
          title={t("error.generic")}
          message={error}
          onRetry={() => void reload()}
          retryLabel={t("common.retry")}
        />
      </Screen>
    );

  if (loading || !data || !task || !user)
    return (
      <Screen scroll>
        <View style={{ gap: 12 }} accessibilityLabel={t("common.loading")}>
          <Skeleton style={{ height: 24, width: 140, borderRadius: 8 }} />
          <Skeleton style={{ height: 220, borderRadius: 16 }} />
          <Skeleton style={{ height: 160, borderRadius: 16 }} />
          <Skeleton style={{ height: 280, borderRadius: 16 }} />
        </View>
      </Screen>
    );

  const { events, comments, attachments } = data;
  const overdue = isOverdue(task.dueDate, task.status);
  const isLeadership = user.role === "DEAN" || user.role === "DEPUTY";
  const isSysAdmin = user.role === "ADMINISTRATOR";
  const canDelegate = (task.ownerId === user.id || isLeadership) && task.status !== "COMPLETED";
  const canDeleteTask = isSysAdmin || user.role === "DEAN";
  const canDeleteAttachment = isLeadership || isSysAdmin || task.ownerId === user.id;

  let gcalLink = "";
  if (task.dueDate) {
    const start = new Date(task.dueDate);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().replace(/-|:|\.\d\d\d/g, "");
    gcalLink = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(task.title)}&dates=${fmt(start)}/${fmt(end)}&details=${encodeURIComponent(task.description || "")}&location=${encodeURIComponent(task.office?.name || "")}`;
  }

  const viewerAttachments: ViewerAttachment[] = attachments.map((a) => ({
    id: a.id,
    fileName: a.fileName,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
  }));

  const tabs: { key: Tab; label: string }[] = [
    { key: "details", label: "Details" },
    { key: "activity", label: "Activity" },
    { key: "comments", label: "Comments" },
  ];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Screen scroll>
        <View style={{ gap: 16 }}>
          {/* Top bar */}
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <Pressable
              onPress={() => nav.navigate("Board")}
              accessibilityRole="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 44,
                flexGrow: 1,
              }}
            >
              <Ionicons name="arrow-back" size={16} color={c.muted} />
              <Txt size={14} weight="700" muted>
                {t("task.back")}
              </Txt>
            </Pressable>
            {canDelegate ? (
              <Button
                title="Delegate"
                icon="person-add-outline"
                variant="secondary"
                small
                onPress={() => setDelegateOpen(true)}
              />
            ) : null}
            {canDeleteTask ? (
              <Button
                title="Delete Task"
                icon="trash-outline"
                variant="danger"
                small
                onPress={() => setDeleteOpen(true)}
              />
            ) : null}
          </View>

          {actionError ? <AlertLine message={actionError} /> : null}

          {/* Main card */}
          <Card style={{ padding: 20 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
                marginBottom: 14,
              }}
            >
              <Txt size={12} weight="700" tracking={0.08} muted>
                {task.code}
              </Txt>
              <StatusBadge status={task.status} />
              {overdue ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: alpha("#EF4444", 0.2),
                    backgroundColor: alpha("#EF4444", 0.1),
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                  }}
                >
                  <Ionicons name="warning-outline" size={12} color={c.red} />
                  <Txt size={10} weight="800" tracking={0.08} upper color={c.red}>
                    Overdue
                  </Txt>
                </View>
              ) : null}
            </View>
            <Txt size={24} weight="800" selectable>
              {task.title}
            </Txt>
            {task.description ? (
              <View
                style={{
                  marginTop: 16,
                  padding: 14,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                }}
              >
                <Txt size={14} color={c.secondary} selectable style={{ lineHeight: 22 }}>
                  {task.description}
                </Txt>
              </View>
            ) : null}
            {task.blockedReason ? (
              <View
                style={{
                  marginTop: 16,
                  flexDirection: "row",
                  gap: 12,
                  padding: 14,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: alpha("#EF4444", 0.2),
                  backgroundColor: alpha("#EF4444", 0.1),
                }}
              >
                <Ionicons name="warning-outline" size={18} color={c.red} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Txt size={14} weight="800" color={c.red} style={{ marginBottom: 4 }}>
                    {t("task.blockedTitle")}
                  </Txt>
                  <Txt size={14} color={c.red}>
                    {task.blockedReason}
                  </Txt>
                </View>
              </View>
            ) : null}

            <View
              style={{ marginTop: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: c.border }}
            >
              {actions.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <Txt size={11} weight="700" tracking={0.08} upper muted>
                    Actions:
                  </Txt>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                    {actions.map((a) => (
                      <Button
                        key={a.to + a.labelKey}
                        title={t(a.labelKey)}
                        variant={a.isDanger ? "danger" : "primary"}
                        disabled={busy}
                        onPress={() => {
                          if (a.needsReason) setPendingMove({ to: a.to, label: t(a.labelKey) });
                          else void transition(a.to);
                        }}
                      />
                    ))}
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons name="information-circle-outline" size={16} color={c.muted} />
                  <Txt size={14} muted style={{ flex: 1 }}>
                    {t("task.noActions", { status: t(STATUS_KEY[task.status]) })}
                  </Txt>
                </View>
              )}
            </View>
          </Card>

          {/* Attachments */}
          <Card style={{ padding: 20 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <Ionicons name="attach" size={18} color={c.accent} />
              <Txt size={13} weight="800" tracking={0.08} upper>
                {t("task.attachments.title")}
              </Txt>
            </View>
            <View style={{ gap: 10, marginBottom: 16 }}>
              {attachments.length === 0 ? (
                <View
                  style={{
                    paddingVertical: 16,
                    alignItems: "center",
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: c.border,
                    borderRadius: 12,
                  }}
                >
                  <Txt size={14} muted>
                    {t("task.attachments.empty")}
                  </Txt>
                </View>
              ) : (
                attachments.map((file, i) => {
                  const tag = fileTag(file.mimeType);
                  return (
                    <View
                      key={file.id}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: c.app,
                        gap: 8,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View
                          style={{
                            borderRadius: 4,
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            backgroundColor: alpha(tag.color, 0.1),
                          }}
                        >
                          <Txt size={10} weight="800" color={tag.color}>
                            {tag.label}
                          </Txt>
                        </View>
                        <Txt size={10} weight="500" muted style={{ flex: 1 }}>
                          {(file.sizeBytes / 1024 / 1024).toFixed(2)} MB
                        </Txt>
                        <Pressable
                          onPress={() => void download(file.id)}
                          hitSlop={10}
                          accessibilityLabel="Download"
                          style={{ padding: 6 }}
                        >
                          <Ionicons name="download-outline" size={18} color={c.muted} />
                        </Pressable>
                        {canDeleteAttachment ? (
                          <Pressable
                            onPress={() => confirmDeleteAttachment(file.id)}
                            disabled={deletingAttachment === file.id}
                            hitSlop={10}
                            accessibilityLabel="Delete"
                            style={{
                              padding: 6,
                              opacity: deletingAttachment === file.id ? 0.5 : 1,
                            }}
                          >
                            {deletingAttachment === file.id ? (
                              <Spinner size="small" />
                            ) : (
                              <Ionicons name="trash-outline" size={18} color={c.red} />
                            )}
                          </Pressable>
                        ) : null}
                      </View>
                      <Pressable
                        onPress={() => setViewer({ open: true, index: i })}
                        accessibilityRole="button"
                        style={{ minHeight: 28, justifyContent: "center" }}
                      >
                        <Txt size={14} weight="700" numberOfLines={1}>
                          {file.fileName}
                        </Txt>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </View>
            <View
              style={{
                alignItems: "center",
                gap: 10,
                padding: 20,
                borderRadius: 12,
                borderWidth: 2,
                borderStyle: "dashed",
                borderColor: c.border,
                backgroundColor: c.app,
              }}
            >
              <Ionicons name="cloud-upload-outline" size={24} color={c.muted} />
              <Txt size={14} weight="500" align="center">
                {uploading ? t("task.attachments.uploading") : t("task.attachments.dragDrop")}
              </Txt>
              <Button
                title={t("task.attachments.upload")}
                variant="secondary"
                small
                busy={uploading}
                disabled={uploading}
                onPress={() => void pickAndUpload()}
              />
            </View>
          </Card>

          {/* Sidebar: tabs */}
          <Card style={{ padding: 0, overflow: "hidden" }}>
            <View
              style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: c.border }}
            >
              {tabs.map((x) => {
                const active = tab === x.key;
                return (
                  <Pressable
                    key={x.key}
                    onPress={() => setTab(x.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      alignItems: "center",
                      justifyContent: "center",
                      borderBottomWidth: 2,
                      borderBottomColor: active ? c.accent : "transparent",
                      backgroundColor: active ? alpha(c.accent, 0.05) : "transparent",
                    }}
                  >
                    <Txt size={12} weight="700" color={active ? c.accent : c.muted}>
                      {x.label}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ padding: 20 }}>
              {tab === "details" ? (
                <View style={{ gap: 20 }}>
                  <View>
                    <Label>{t("task.details.owner")}</Label>
                    <Txt size={14} weight="700">
                      {task.owner?.fullName ?? t("task.details.unassigned")}
                    </Txt>
                  </View>
                  <View>
                    <Label>{t("task.details.category")}</Label>
                    <Txt size={14} weight="700">
                      {task.category?.name ?? "—"}
                    </Txt>
                  </View>
                  <View>
                    <Label>{t("task.details.office")}</Label>
                    <Txt size={14} weight="700">
                      {task.office?.name ?? "—"}
                    </Txt>
                  </View>
                  <View>
                    <Label>{t("task.details.dueDate")}</Label>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: 8,
                        paddingStart: 12,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: c.app,
                      }}
                    >
                      <Txt size={14} weight="700" color={overdue ? c.red : c.primary}>
                        {task.dueDate ? formatDate(task.dueDate) : "—"}
                      </Txt>
                      {gcalLink ? (
                        <Pressable
                          onPress={() => void Linking.openURL(gcalLink)}
                          accessibilityLabel="Add to Calendar"
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: c.border,
                            backgroundColor: c.panel,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Ionicons name="calendar-outline" size={16} color={c.muted} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </View>
              ) : null}

              {tab === "activity" ? (
                events.length === 0 ? (
                  <Txt size={12} muted align="center" style={{ paddingVertical: 16 }}>
                    {t("task.history.empty")}
                  </Txt>
                ) : (
                  <View
                    style={{
                      borderStartWidth: 1,
                      borderStartColor: c.border,
                      marginStart: 8,
                      gap: 24,
                    }}
                  >
                    {events.map((ev) => (
                      <View key={ev.id} style={{ paddingStart: 24 }}>
                        <View
                          style={{
                            position: "absolute",
                            start: -5,
                            top: 5,
                            width: 10,
                            height: 10,
                            borderRadius: 5,
                            backgroundColor: c.accent,
                            borderWidth: 2,
                            borderColor: c.panel,
                          }}
                        />
                        <Txt size={14} weight="700" style={{ textTransform: "capitalize" }}>
                          {ev.type.replace(/_/g, " ").toLowerCase()}
                        </Txt>
                        <Txt size={10} muted style={{ marginTop: 2 }}>
                          {ev.actor?.fullName ?? "System"} · {formatDateTime(ev.createdAt)}
                        </Txt>
                        {ev.note ? (
                          <View
                            style={{
                              marginTop: 8,
                              padding: 8,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: c.border,
                              backgroundColor: c.app,
                            }}
                          >
                            <Txt size={12} color={c.secondary} style={{ fontStyle: "italic" }}>
                              {`"${ev.note}"`}
                            </Txt>
                          </View>
                        ) : null}
                      </View>
                    ))}
                  </View>
                )
              ) : null}

              {tab === "comments" ? (
                <View style={{ gap: 16 }}>
                  <View style={{ gap: 12 }}>
                    {comments.length === 0 ? (
                      <Txt size={12} muted align="center" style={{ paddingVertical: 16 }}>
                        {t("task.comments.empty")}
                      </Txt>
                    ) : null}
                    {comments.map((cm) => (
                      <View
                        key={cm.id}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: c.border,
                          backgroundColor: c.app,
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 8,
                            marginBottom: 8,
                          }}
                        >
                          <Avatar name={cm.author.fullName} size={22} />
                          <Txt size={12} weight="700" style={{ flex: 1 }} numberOfLines={1}>
                            {cm.author.fullName}
                          </Txt>
                          <Txt size={10} muted>
                            {formatDateTime(cm.createdAt)}
                          </Txt>
                        </View>
                        <Txt size={13} color={c.secondary} selectable style={{ lineHeight: 20 }}>
                          {cm.body}
                        </Txt>
                      </View>
                    ))}
                  </View>
                  <View
                    style={{ paddingTop: 16, borderTopWidth: 1, borderTopColor: c.border, gap: 8 }}
                  >
                    <TextInput
                      value={comment}
                      onChangeText={setComment}
                      multiline
                      placeholder={t("task.comments.placeholder")}
                      placeholderTextColor={c.faint}
                      style={{
                        minHeight: 72,
                        textAlignVertical: "top",
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: c.app,
                        color: c.primary,
                        padding: 12,
                        fontSize: 13,
                      }}
                    />
                    <Button
                      title={t("task.comments.post")}
                      busy={busy}
                      disabled={busy || !comment.trim()}
                      onPress={() => void postComment()}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          </Card>
          {refreshing ? <Spinner size="small" /> : null}
        </View>
      </Screen>

      <ReasonModal
        visible={!!pendingMove}
        title={pendingMove?.label ?? "Action Required"}
        description={
          pendingMove?.to === "BLOCKED"
            ? t("task.modal.reasonRequired")
            : t("task.modal.commentRequired")
        }
        minLength={3}
        busy={busy}
        hint={(rem) =>
          rem > 0 ? t("task.modal.charactersLeft", { count: rem }) : t("task.modal.ready")
        }
        onClose={() => setPendingMove(null)}
        onSubmit={(reason) => {
          if (pendingMove) void transition(pendingMove.to, reason);
        }}
      />

      <DelegateModal
        visible={delegateOpen}
        taskId={id}
        meId={user.id}
        onClose={() => setDelegateOpen(false)}
        onDone={() => {
          setDelegateOpen(false);
          void silentReload();
        }}
        onError={(m) => setActionError(m)}
      />

      <Modal
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete Task"
        description="Are you sure you want to permanently delete this task?"
      >
        <View style={{ gap: 16 }}>
          <View
            style={{
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: alpha("#EF4444", 0.2),
              backgroundColor: alpha("#EF4444", 0.1),
            }}
          >
            <Txt size={14} color={c.red}>
              This action cannot be undone. All comments, attachments, and history will be lost.
            </Txt>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              title={t("common.cancel")}
              variant="ghost"
              onPress={() => setDeleteOpen(false)}
              style={{ flex: 1 }}
            />
            <Button
              title="Delete"
              icon="trash-outline"
              variant="dangerSolid"
              busy={deleting}
              disabled={deleting}
              onPress={() => void deleteTask()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </Modal>

      <AttachmentViewer
        taskId={id}
        attachments={viewerAttachments}
        initialIndex={viewer.index}
        open={viewer.open}
        onClose={() => setViewer((v) => ({ ...v, open: false }))}
      />
    </KeyboardAvoidingView>
  );
}

function DelegateModal({
  visible,
  taskId,
  meId,
  onClose,
  onDone,
  onError,
}: {
  visible: boolean;
  taskId: string;
  meId: string;
  onClose: () => void;
  onDone: () => void;
  onError: (m: string) => void;
}) {
  const { palette: c } = usePrefs();
  const errText = useErrText();
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [delegateId, setDelegateId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDelegateId("");
    setReason("");
    setLoading(true);
    // The web reads /users; fall back to the assignable list when the role may not list users.
    Api.users()
      .then((u) => setUsers(u.map((x) => ({ id: x.id, fullName: x.fullName, role: x.role }))))
      .catch(() => assignableUsers().then(setUsers))
      .catch(() => onError("Failed to load users"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function submit() {
    if (!delegateId || !reason.trim()) return;
    setBusy(true);
    try {
      await Api.delegate(taskId, delegateId, reason);
      onDone();
    } catch (e) {
      onError(errText(e, "Delegation failed"));
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      onClose={onClose}
      title="Delegate Task"
      description="Search for a user by name or role to delegate this task to."
    >
      {loading ? (
        <View style={{ paddingVertical: 32, alignItems: "center" }}>
          <Spinner />
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          <UserCombobox
            users={users}
            value={delegateId}
            onChange={setDelegateId}
            label="Delegate To"
            placeholder="Select a user..."
            excludeId={meId}
          />
          <View>
            <Txt size={10} weight="700" tracking={0.08} upper muted style={{ marginBottom: 6 }}>
              Reason for Delegation
            </Txt>
            <TextInput
              value={reason}
              onChangeText={setReason}
              multiline
              placeholder="Why are you delegating this task?"
              placeholderTextColor={c.faint}
              style={{
                minHeight: 80,
                textAlignVertical: "top",
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.app,
                color: c.primary,
                padding: 12,
                fontSize: 14,
              }}
            />
          </View>
          <ModalButtons
            cancelLabel="Cancel"
            submitLabel="Delegate"
            busy={busy}
            disabled={busy || !delegateId || !reason.trim()}
            onCancel={onClose}
            onSubmit={() => void submit()}
          />
        </View>
      )}
    </Modal>
  );
}
