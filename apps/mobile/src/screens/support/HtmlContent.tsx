import React, { useMemo } from "react";
import { Linking, Text, View } from "react-native";
import { Image } from "expo-image";
import { FONT } from "../../theme";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { parseHtml, type Inline } from "./helpData";

function Inlines({
  list,
  size,
  color,
  weight,
}: {
  list: Inline[];
  size: number;
  color: string;
  weight?: boolean;
}) {
  const { palette: c } = usePrefs();
  return (
    <>
      {list.map((i, k) => (
        <Text
          key={k}
          onPress={i.href ? () => void Linking.openURL(i.href as string) : undefined}
          style={{
            fontFamily: i.bold || weight ? FONT["700"] : FONT["400"],
            fontStyle: i.italic ? "italic" : "normal",
            color: i.href || i.code ? c.accent : i.bold ? c.primary : color,
            backgroundColor: i.code ? c.app : undefined,
            fontSize: i.code ? size - 1 : size,
          }}
        >
          {i.text}
        </Text>
      ))}
    </>
  );
}

/** Native rendering of the help article HTML (the web's SafeHtml + prose styles). */
export function HtmlContent({ html, large }: { html: string; large?: boolean }) {
  const { palette: c } = usePrefs();
  const blocks = useMemo(() => parseHtml(html), [html]);
  const size = large ? 16 : 14;
  return (
    <View style={{ gap: large ? 14 : 10 }}>
      {blocks.map((b, k) => {
        if (b.kind === "p")
          return (
            <Text key={k} style={{ lineHeight: size * 1.6 }}>
              <Inlines list={b.inlines} size={size} color={c.secondary} />
            </Text>
          );
        if (b.kind === "h")
          return (
            <Text key={k} style={{ marginTop: 8, lineHeight: size * 1.5 }}>
              <Inlines
                list={b.inlines}
                size={b.level <= 2 ? size + 4 : size + 2}
                color={c.primary}
                weight
              />
            </Text>
          );
        if (b.kind === "li")
          return (
            <View key={k} style={{ flexDirection: "row", gap: 8, paddingStart: 8 + b.depth * 16 }}>
              <Text
                style={{ fontFamily: FONT["700"], color: c.muted, fontSize: size, minWidth: 16 }}
              >
                {b.marker}
              </Text>
              <Text style={{ flex: 1, lineHeight: size * 1.5 }}>
                <Inlines list={b.inlines} size={size} color={c.secondary} />
              </Text>
            </View>
          );
        if (b.kind === "quote")
          return (
            <View
              key={k}
              style={{
                borderStartWidth: 4,
                borderStartColor: c.accent,
                backgroundColor: c.panel,
                paddingVertical: 8,
                paddingHorizontal: 16,
                borderRadius: 8,
              }}
            >
              <Text style={{ lineHeight: size * 1.5 }}>
                <Inlines list={b.inlines} size={size} color={c.primary} />
              </Text>
            </View>
          );
        if (b.kind === "pre")
          return (
            <View
              key={k}
              style={{
                backgroundColor: c.app,
                borderColor: c.border,
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <Text style={{ fontFamily: FONT["500"], color: c.accent, fontSize: 12 }}>
                {b.text}
              </Text>
            </View>
          );
        if (b.kind === "img")
          return (
            <Image
              key={k}
              source={{ uri: b.src }}
              contentFit="contain"
              style={{
                width: "100%",
                aspectRatio: 16 / 9,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.border,
              }}
            />
          );
        return <View key={k} style={{ height: 1, backgroundColor: alpha(c.border, 1) }} />;
      })}
    </View>
  );
}
