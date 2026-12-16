import React, { useCallback, useEffect, useState } from "react";
import { Modal as RNModal, Pressable, View } from "react-native";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../../api/endpoints";
import { API_URL } from "../../config";
import { Button, Spinner, Txt } from "../../components/ui";
import { usePrefs } from "../../prefs";
import { useErrText } from "./common";

export interface ViewerAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
}

/** Mirrors components/layout/AttachmentViewer.tsx: signed link, prev / next, open externally. */
export function AttachmentViewer({
  taskId,
  attachments,
  initialIndex,
  open,
  onClose,
}: {
  taskId: string;
  attachments: ViewerAttachment[];
  initialIndex: number;
  open: boolean;
  onClose: () => void;
}) {
  const { palette: c } = usePrefs();
  const errText = useErrText();
  const [index, setIndex] = useState(initialIndex);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = attachments[index];

  useEffect(() => {
    if (open) {
      setIndex(initialIndex);
      setUrl(null);
      setError(null);
    }
  }, [open, initialIndex]);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    setError(null);
    setUrl(null);
    try {
      const r = await Api.signedUrl(taskId, current.id);
      if (r.url.startsWith("/") && !r.url.startsWith("//")) setUrl(`${API_URL}${r.url}`);
      else if (r.url.startsWith(API_URL)) setUrl(r.url);
      else throw new Error("Invalid attachment URL");
    } catch (e) {
      setError(errText(e, "Failed to load attachment"));
    } finally {
      setLoading(false);
    }
  }, [taskId, current, errText]);

  useEffect(() => {
    if (open && current) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current?.id]);

  if (!current) return null;
  const isImage = current.mimeType.startsWith("image/");
  const btn = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    off?: boolean,
  ) => (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityLabel={label}
      hitSlop={8}
      style={{ padding: 10, opacity: off ? 0.3 : 1 }}
    >
      <Ionicons name={icon} size={22} color="#FFFFFF" />
    </Pressable>
  );
  return (
    <RNModal visible={open} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#0B1220", paddingTop: 44 }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}>
          <Txt size={14} weight="700" color="#FFFFFF" numberOfLines={1} style={{ flex: 1 }}>
            {current.fileName}
          </Txt>
          {url
            ? btn("open-outline", "Open in new tab", () => void WebBrowser.openBrowserAsync(url))
            : null}
          {url
            ? btn("download-outline", "Download", () => void WebBrowser.openBrowserAsync(url))
            : null}
          {btn("close", "Close", onClose)}
        </View>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }}>
          {loading ? (
            <View style={{ alignItems: "center", gap: 12 }}>
              <Spinner />
              <Txt size={14} color="#FFFFFF">
                Loading…
              </Txt>
            </View>
          ) : error ? (
            <View style={{ alignItems: "center", gap: 12 }}>
              <Ionicons name="alert-circle-outline" size={32} color={c.red} />
              <Txt size={14} weight="700" color={c.red} align="center">
                {error}
              </Txt>
              <Button title="Retry" variant="secondary" onPress={() => void load()} />
            </View>
          ) : url && isImage ? (
            <Image
              source={{ uri: url }}
              style={{ width: "100%", height: "100%" }}
              contentFit="contain"
            />
          ) : url ? (
            <View style={{ alignItems: "center", gap: 16 }}>
              <Ionicons name="document-text-outline" size={48} color="#FFFFFF" />
              <Txt size={16} weight="700" color="#FFFFFF" align="center">
                {current.fileName}
              </Txt>
              <Button
                title="Open in new tab"
                icon="open-outline"
                onPress={() => void WebBrowser.openBrowserAsync(url)}
              />
            </View>
          ) : null}
        </View>
        {attachments.length > 1 ? (
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              paddingHorizontal: 24,
              paddingBottom: 32,
            }}
          >
            {btn(
              "chevron-back",
              "Previous",
              () => setIndex((i) => Math.max(0, i - 1)),
              index === 0,
            )}
            <Txt size={13} color="#FFFFFF" style={{ alignSelf: "center" }}>
              {index + 1} / {attachments.length}
            </Txt>
            {btn(
              "chevron-forward",
              "Next",
              () => setIndex((i) => Math.min(attachments.length - 1, i + 1)),
              index === attachments.length - 1,
            )}
          </View>
        ) : null}
      </View>
    </RNModal>
  );
}
