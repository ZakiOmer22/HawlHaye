import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  type ScrollViewInstance,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { useRoute, type RouteProp } from "@react-navigation/native";
import {
  SupportApi,
  type PickedImage,
  type SupportTicket,
  type TicketStatus,
} from "../../api/support";
import { Card, ErrorState, Pill, Screen, Skeleton, Spinner, Txt } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import { useAuth } from "../../auth/AuthContext";
import type { MainStackParams } from "../../navigation/types";
import { formatDateTime } from "../../lib/format";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import {
  CATEGORY_MAP,
  Label,
  PRIORITY_MAP,
  STATUSES,
  STATUS_MAP,
  errMsg,
  mediaUrl,
  statusColor,
  ticketNo,
} from "./common";

export function TicketDetailScreen() {
  const { id } = useRoute<RouteProp<MainStackParams, "TicketDetail">>().params;
  const { t, palette: c } = usePrefs();
  const { user } = useAuth();
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [text, setText] = useState("");
  const [image, setImage] = useState<PickedImage | null>(null);
  const [sending, setSending] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const alive = useRef(true);
  const count = useRef(0);

  const load = useCallback(
    async (mode: "initial" | "pull" | "silent") => {
      if (mode === "pull") setRefreshing(true);
      try {
        const r = await SupportApi.ticket(id);
        if (!alive.current) return;
        setTicket(r);
        setError(null);
      } catch (e) {
        if (alive.current && mode !== "silent") setError(errMsg(e, "Failed to load ticket."));
      } finally {
        if (alive.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    alive.current = true;
    void load("initial");
    const timer = setInterval(() => void load("silent"), 4000);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    const n = ticket?.replies.length ?? 0;
    if (n !== count.current) {
      count.current = n;
      setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [ticket?.replies.length]);

  async function pickImage() {
    const r = await DocumentPicker.getDocumentAsync({
      type: "image/*",
      copyToCacheDirectory: true,
    });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setImage({ uri: a.uri, name: a.name, type: a.mimeType ?? "image/jpeg" });
  }

  async function send() {
    if (!ticket || (!text.trim() && !image)) return;
    setSending(true);
    setActionError(null);
    try {
      await SupportApi.reply(id, text.trim() || t("support.image_attached"), image);
      setText("");
      setImage(null);
      await load("silent");
    } catch (e) {
      setActionError(errMsg(e, "Failed to send reply."));
    } finally {
      setSending(false);
    }
  }

  async function changeStatus(s: TicketStatus) {
    if (!ticket) return;
    setStatusBusy(true);
    setActionError(null);
    try {
      await SupportApi.setStatus(id, s);
      setTicket({ ...ticket, status: s });
    } catch (e) {
      setActionError(errMsg(e, "Failed to update status."));
    } finally {
      setStatusBusy(false);
    }
  }

  if (loading && !ticket)
    return (
      <Screen>
        <Skeleton style={{ height: 32, width: 240, marginBottom: 16 }} />
        <Skeleton style={{ height: 160, borderRadius: 16, marginBottom: 12 }} />
        <Skeleton style={{ height: 200, borderRadius: 16 }} />
      </Screen>
    );
  if (!ticket)
    return (
      <Screen>
        <ErrorState message={error ?? "Ticket not found"} onRetry={() => void load("initial")} />
      </Screen>
    );

  const canChangeStatus = user?.role === "ADMINISTRATOR" || user?.role === "DEAN";
  const closed = ticket.status === "RESOLVED" || ticket.status === "CLOSED";
  const sc = statusColor(ticket.status, c);

  const Bubble = ({
    name,
    when,
    body,
    img,
    mine,
    staff,
  }: {
    name: string;
    when: string;
    body: string;
    img?: string | null;
    mine?: boolean;
    staff?: boolean;
  }) => (
    <View style={{ flexDirection: mine ? "row-reverse" : "row", gap: 12 }}>
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: staff ? c.panel : alpha(c.accent, 0.1),
          borderWidth: 1,
          borderColor: staff ? c.border : alpha(c.accent, 0.2),
        }}
      >
        <Ionicons
          name={staff ? "shield-half-outline" : "person-outline"}
          size={18}
          color={staff ? c.primary : c.accent}
        />
      </View>
      <View style={{ flex: 1, alignItems: mine ? "flex-end" : "flex-start" }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            marginBottom: 6,
          }}
        >
          <Txt size={14} weight="700">
            {name}
          </Txt>
          {staff ? (
            <View
              style={{
                backgroundColor: c.accent,
                borderRadius: 6,
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            >
              <Txt size={9} weight="700" upper color={c.accentText}>
                {t("support.staff")}
              </Txt>
            </View>
          ) : null}
          <Txt size={10} muted>
            {when}
          </Txt>
        </View>
        <View
          style={{
            maxWidth: "95%",
            borderRadius: 16,
            padding: 14,
            borderWidth: 1,
            borderColor: mine ? alpha(c.accent, 0.2) : c.border,
            backgroundColor: mine ? c.accent : c.panel,
            borderTopStartRadius: mine ? 16 : 0,
            borderTopEndRadius: mine ? 0 : 16,
          }}
        >
          <Txt
            size={14}
            color={mine ? c.accentText : c.secondary}
            style={{ lineHeight: 21 }}
            selectable
          >
            {body}
          </Txt>
          {img ? (
            <Image
              source={{ uri: mediaUrl(img) }}
              contentFit="contain"
              style={{
                width: 240,
                height: 200,
                marginTop: 12,
                borderRadius: 12,
                backgroundColor: "rgba(0,0,0,0.5)",
              }}
            />
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    <Screen pad={false}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scroller}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 16 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("pull")}
              tintColor={c.accent}
            />
          }
        >
          <View>
            <Txt size={22} weight="900" tracking={-0.025}>
              {ticket.subject}
            </Txt>
            <Txt size={12} weight="700" muted style={{ marginTop: 4 }}>
              {ticketNo(ticket.id)} • {formatDateTime(ticket.createdAt)}
            </Txt>
          </View>
          {actionError ? <ErrorState message={actionError} /> : null}
          <Card>
            <View
              style={{
                borderBottomWidth: 1,
                borderBottomColor: c.border,
                paddingBottom: 8,
                marginBottom: 16,
              }}
            >
              <Txt size={14} weight="700" upper tracking={0.05} muted>
                {t("support.ticket_details")}
              </Txt>
            </View>
            <View style={{ gap: 16 }}>
              <View>
                <Label>{t("support.status")}</Label>
                {canChangeStatus ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <SelectField<TicketStatus>
                      value={ticket.status}
                      onChange={(s) => void changeStatus(s)}
                      options={STATUSES.map((s) => ({ value: s, label: t(STATUS_MAP[s]) }))}
                    />
                    {statusBusy ? <Spinner size="small" /> : null}
                  </View>
                ) : (
                  <Pill label={t(STATUS_MAP[ticket.status])} color={sc} size={12} />
                )}
              </View>
              <View style={{ flexDirection: "row", gap: 16 }}>
                <View style={{ flex: 1 }}>
                  <Label>{t("support.priority")}</Label>
                  <Txt size={14} weight="700">
                    {t(PRIORITY_MAP[ticket.priority])}
                  </Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Label>{t("support.category.select")}</Label>
                  <Txt size={14} weight="700">
                    {t(CATEGORY_MAP[ticket.category] ?? "support.category.other")}
                  </Txt>
                </View>
              </View>
              <View>
                <Label>{t("support.created_by")}</Label>
                <Txt size={14} weight="700">
                  {ticket.createdBy.fullName}
                </Txt>
              </View>
              <View>
                <Label>{t("support.last_updated")}</Label>
                <Txt size={14} weight="700">
                  {formatDateTime(
                    ticket.replies[ticket.replies.length - 1]?.createdAt || ticket.createdAt,
                  )}
                </Txt>
              </View>
            </View>
          </Card>

          <Bubble
            name={ticket.createdBy.fullName}
            when={formatDateTime(ticket.createdAt)}
            body={ticket.description}
            img={ticket.imageUrl}
          />
          {ticket.replies.map((r) => (
            <Bubble
              key={r.id}
              name={r.author.fullName}
              when={formatDateTime(r.createdAt)}
              body={r.message}
              img={r.imageUrl}
              mine={r.author.id === ticket.createdBy.id}
              staff={r.author.role === "ADMINISTRATOR"}
            />
          ))}
        </ScrollView>

        {!closed ? (
          <View
            style={{
              padding: 12,
              borderTopWidth: 1,
              borderTopColor: c.border,
              backgroundColor: c.panel,
              paddingBottom: 100,
            }}
          >
            {image ? (
              <View style={{ marginBottom: 12, alignSelf: "flex-start" }}>
                <Image
                  source={{ uri: image.uri }}
                  style={{
                    height: 80,
                    width: 80,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                  }}
                />
                <Pressable
                  onPress={() => setImage(null)}
                  accessibilityLabel="Remove image"
                  style={{
                    position: "absolute",
                    top: -8,
                    end: -8,
                    backgroundColor: "#EF4444",
                    borderRadius: 12,
                    padding: 4,
                  }}
                >
                  <Ionicons name="close" size={12} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
              <View
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "flex-end",
                  gap: 8,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                }}
              >
                <Pressable
                  onPress={() => void pickImage()}
                  accessibilityLabel="Attach image"
                  style={{ padding: 8 }}
                >
                  <Ionicons name="image-outline" size={20} color={c.muted} />
                </Pressable>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder={t("support.reply_placeholder")}
                  placeholderTextColor={c.faint}
                  multiline
                  style={{
                    flex: 1,
                    color: c.primary,
                    fontSize: 14,
                    paddingVertical: 8,
                    maxHeight: 120,
                  }}
                />
              </View>
              <Pressable
                onPress={() => void send()}
                disabled={sending || (!text.trim() && !image)}
                accessibilityLabel="Send"
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  backgroundColor: c.accent,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: sending || (!text.trim() && !image) ? 0.5 : 1,
                }}
              >
                {sending ? (
                  <Spinner size="small" />
                ) : (
                  <Ionicons name="send" size={20} color={c.accentText} />
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={{
              padding: 16,
              paddingBottom: 100,
              borderTopWidth: 1,
              borderTopColor: c.border,
              backgroundColor: alpha(c.app, 0.5),
              flexDirection: "row",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Ionicons name="checkmark-circle-outline" size={16} color={c.muted} />
            <Txt size={14} weight="700" muted>
              {t("support.ticket_closed_msg")}
            </Txt>
          </View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}
