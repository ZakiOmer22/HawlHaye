import React, { useState } from "react";
import { Linking, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { ApiError } from "../../api/client";
import type { TicketStatus } from "../../api/support";
import { Button, Field, Modal, Txt } from "../../components/ui";
import type { MainStackParams } from "../../navigation/types";
import { usePrefs } from "../../prefs";
import type { Palette } from "../../theme";
import type { TranslationKey } from "../../i18n";
import { API_URL } from "../../config";

export const useNav = () => useNavigation<NativeStackNavigationProp<MainStackParams>>();

export function errMsg(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback;
}

export const STATUS_MAP: Record<TicketStatus, TranslationKey> = {
  OPEN: "support.status.open",
  IN_PROGRESS: "support.status.in_progress",
  RESOLVED: "support.status.resolved",
  CLOSED: "support.status.closed",
};
export const STATUSES: TicketStatus[] = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

export const CATEGORY_MAP: Record<string, TranslationKey> = {
  "Technical Issue": "support.category.technical",
  "Feature Request": "support.category.feature",
  "Account & Access": "support.category.account",
  "Bug Report": "support.category.bug",
  Other: "support.category.other",
};

export const PRIORITY_MAP = {
  LOW: "support.priority.low",
  MEDIUM: "support.priority.medium",
  HIGH: "support.priority.high",
  URGENT: "support.priority.urgent",
} as const satisfies Record<string, TranslationKey>;

export function statusColor(status: TicketStatus, c: Palette): string {
  if (status === "OPEN") return c.blue;
  if (status === "IN_PROGRESS") return c.amber;
  if (status === "RESOLVED") return c.emerald;
  return c.muted;
}

export function ticketNo(id: string): string {
  return `#${id.slice(-6).toUpperCase()}`;
}

/** Relative image URLs from the API are served by the API host. */
export function mediaUrl(url: string): string {
  return /^https?:\/\//i.test(url) || url.startsWith("data:") ? url : `${API_URL}${url}`;
}

export function openUrl(url: string) {
  if (/^https?:\/\//i.test(url)) void Linking.openURL(url);
}

/** Web's unified "confirm your password" dialog. */
export function PasswordModal({
  visible,
  title,
  description,
  onClose,
  onConfirm,
  busy,
}: {
  visible: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: (password: string) => void;
  busy: boolean;
}) {
  const { palette: c } = usePrefs();
  const [pw, setPw] = useState("");
  const close = () => {
    setPw("");
    onClose();
  };
  return (
    <Modal visible={visible} onClose={close} title={title} description={description}>
      <View style={{ alignItems: "center", marginBottom: 16 }}>
        <Ionicons name="lock-closed-outline" size={32} color={c.accent} />
      </View>
      <Field
        secure
        placeholder="Password"
        value={pw}
        onChangeText={setPw}
        autoCapitalize="none"
        onSubmitEditing={() => pw && onConfirm(pw)}
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button variant="secondary" title="Cancel" small onPress={close} style={{ flex: 1 }} />
        <Button
          title="Confirm"
          small
          busy={busy}
          disabled={!pw}
          onPress={() => {
            onConfirm(pw);
            setPw("");
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Modal>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return (
    <Txt size={10} weight="700" tracking={0.1} upper muted style={{ marginBottom: 6 }}>
      {children}
    </Txt>
  );
}
