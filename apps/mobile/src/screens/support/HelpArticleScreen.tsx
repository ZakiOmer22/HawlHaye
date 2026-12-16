import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ScrollViewInstance,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { SupportApi } from "../../api/support";
import { Button, Card, Loading, Screen, Txt } from "../../components/ui";
import type { MainStackParams } from "../../navigation/types";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { errMsg, openUrl, useNav } from "./common";
import { HtmlContent } from "./HtmlContent";
import { helpIcon, isHttpUrl, readingTime, safeEmbedUrl, type HelpCategory } from "./helpData";

function Chip({
  icon,
  label,
  accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accent?: boolean;
}) {
  const { palette: c } = usePrefs();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 4,
        backgroundColor: accent ? alpha(c.accent, 0.1) : c.panel,
        borderColor: accent ? alpha(c.accent, 0.2) : c.border,
      }}
    >
      <Ionicons name={icon} size={14} color={accent ? c.accent : c.secondary} />
      <Txt size={12} weight="700" color={accent ? c.accent : c.secondary}>
        {label}
      </Txt>
    </View>
  );
}

export function HelpArticleScreen() {
  const { category: slug, articleId } =
    useRoute<RouteProp<MainStackParams, "HelpArticle">>().params;
  const { palette: c } = usePrefs();
  const nav = useNav();
  const [cats, setCats] = useState<HelpCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<"yes" | "no" | null>(null);
  const [progress, setProgress] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);

  const load = useCallback(async (pull: boolean) => {
    if (pull) setRefreshing(true);
    try {
      setCats(await SupportApi.help());
      setError(null);
    } catch (e) {
      setError(errMsg(e, "Failed to load article"));
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    void load(false);
  }, [load]);
  useEffect(() => {
    setFeedback(null);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [slug, articleId]);

  const found = useMemo(() => {
    const cat = cats?.find((x) => x.slug === slug);
    if (!cat) return null;
    const i = cat.articles.findIndex((a) => a.id === articleId);
    if (i === -1) return null;
    return {
      cat,
      article: cat.articles[i],
      related: cat.articles.filter((a) => a.id !== articleId).slice(0, 3),
      prev: i > 0 ? cat.articles[i - 1] : null,
      next: i < cat.articles.length - 1 ? cat.articles[i + 1] : null,
    };
  }, [cats, slug, articleId]);

  if (error || (cats && !found))
    return (
      <Screen>
        <View style={{ alignItems: "center", padding: 16 }}>
          <Ionicons name="book-outline" size={48} color={c.muted} />
          <Txt size={22} weight="700" style={{ marginTop: 12, marginBottom: 8 }}>
            Article not found
          </Txt>
          <Txt color={c.secondary} align="center" style={{ marginBottom: 24 }}>
            {error ?? ""}
          </Txt>
          <Button title="Back to Help Center" onPress={() => nav.navigate("Help")} />
          {error ? (
            <Button
              variant="secondary"
              small
              title="Retry"
              onPress={() => void load(false)}
              style={{ marginTop: 12 }}
            />
          ) : null}
        </View>
      </Screen>
    );
  if (!cats || !found) return <Loading />;
  const { cat, article, related, prev, next } = found;
  const goto = (id: string) => nav.push("HelpArticle", { category: cat.slug, articleId: id });
  const embed = safeEmbedUrl(article.videoUrl);

  return (
    <Screen pad={false}>
      <View style={{ height: 4, backgroundColor: "transparent" }}>
        <View style={{ height: 4, width: `${progress}%`, backgroundColor: c.accent }} />
      </View>
      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          const total = contentSize.height - layoutMeasurement.height;
          setProgress(total > 0 ? Math.min(100, Math.max(0, (contentOffset.y / total) * 100)) : 0);
        }}
        contentContainerStyle={{ padding: 16, paddingBottom: 184 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={c.accent}
          />
        }
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 20,
          }}
        >
          <Pressable onPress={() => nav.navigate("Help")}>
            <Txt size={14} muted>
              Help Center
            </Txt>
          </Pressable>
          <Ionicons name="chevron-forward" size={14} color={c.faint} />
          <Pressable
            onPress={() => nav.navigate("Help")}
            style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
          >
            <Ionicons name={helpIcon(cat.icon)} size={14} color={c.muted} />
            <Txt size={14} muted>
              {cat.name}
            </Txt>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          <Chip accent icon={helpIcon(cat.icon)} label={cat.name} />
          <Chip icon="time-outline" label={`${readingTime(article.content)} min read`} />
          <Chip icon="calendar-outline" label="Updated recently" />
        </View>
        <Txt size={30} weight="900" tracking={-0.025} style={{ lineHeight: 34, marginBottom: 16 }}>
          {article.title}
        </Txt>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 16,
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: c.border,
            paddingVertical: 12,
            marginBottom: 24,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: c.panel,
                borderColor: c.border,
                borderWidth: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="person-outline" size={14} color={c.secondary} />
            </View>
            <Txt size={14} weight="700">
              CECIT Support
            </Txt>
          </View>
          <Pressable
            onPress={() =>
              void Share.share({
                message: `${article.title}\n\n${article.content
                  .replace(/<[^>]+>/g, " ")
                  .replace(/\s+/g, " ")
                  .trim()}`,
              })
            }
            style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
          >
            <Ionicons name="share-social-outline" size={16} color={c.secondary} />
            <Txt size={14} weight="700" color={c.secondary}>
              Share
            </Txt>
          </Pressable>
        </View>

        {article.videoUrl && isHttpUrl(article.videoUrl) ? (
          embed ? (
            <Button
              variant="secondary"
              icon="play-circle-outline"
              title="Watch video"
              onPress={() => openUrl(embed)}
              style={{ marginBottom: 24 }}
            />
          ) : (
            <Pressable
              onPress={() => openUrl(article.videoUrl as string)}
              style={{ marginBottom: 24 }}
            >
              <Txt size={14} weight="700" color={c.accent}>
                Watch video
              </Txt>
            </Pressable>
          )
        ) : null}

        <HtmlContent html={article.content} large />

        {isHttpUrl(article.fileUrl) ? (
          <Card style={{ marginTop: 32, gap: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <View
                style={{ padding: 12, borderRadius: 12, backgroundColor: alpha(c.accent, 0.1) }}
              >
                <Ionicons name="document-text-outline" size={24} color={c.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt size={14} weight="700">
                  Attached Document
                </Txt>
                <Txt size={12} muted style={{ marginTop: 2 }}>
                  Download the supplementary file for this article.
                </Txt>
              </View>
            </View>
            <Button
              variant="secondary"
              small
              title="Download File"
              onPress={() => void Linking.openURL(article.fileUrl as string)}
            />
          </Card>
        ) : null}

        <View style={{ marginTop: 32, gap: 12 }}>
          {prev ? (
            <Card onPress={() => goto(prev.id)}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4 }}>
                <Ionicons name="arrow-back" size={12} color={c.muted} />
                <Txt size={12} weight="700" muted>
                  Previous
                </Txt>
              </View>
              <Txt size={14} weight="700" numberOfLines={1}>
                {prev.title}
              </Txt>
            </Card>
          ) : null}
          {next ? (
            <Card onPress={() => goto(next.id)}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: 4,
                  marginBottom: 4,
                }}
              >
                <Txt size={12} weight="700" muted>
                  Next
                </Txt>
                <Ionicons name="arrow-forward" size={12} color={c.muted} />
              </View>
              <Txt size={14} weight="700" numberOfLines={1} align="right">
                {next.title}
              </Txt>
            </Card>
          ) : null}
        </View>

        <Card style={{ marginTop: 32, alignItems: "center", padding: 24 }}>
          {feedback ? (
            <View style={{ alignItems: "center" }}>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: alpha(c.emerald, 0.1),
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 16,
                }}
              >
                <Ionicons name="thumbs-up-outline" size={28} color={c.emerald} />
              </View>
              <Txt size={20} weight="900" style={{ marginBottom: 8 }}>
                Thanks for your feedback!
              </Txt>
              <Txt size={14} color={c.secondary} align="center">
                We're glad this article was helpful to you.
              </Txt>
            </View>
          ) : (
            <>
              <Txt size={20} weight="900" style={{ marginBottom: 8 }}>
                Was this article helpful?
              </Txt>
              <Txt size={14} color={c.secondary} align="center" style={{ marginBottom: 20 }}>
                Your feedback helps us improve our documentation.
              </Txt>
              <View style={{ gap: 12, alignSelf: "stretch" }}>
                <Button
                  variant="secondary"
                  icon="thumbs-up-outline"
                  title="Yes, it helped"
                  onPress={() => setFeedback("yes")}
                />
                <Button
                  variant="secondary"
                  icon="thumbs-down-outline"
                  title="No, it needs work"
                  onPress={() => setFeedback("no")}
                />
              </View>
            </>
          )}
        </Card>

        {related.length > 0 ? (
          <View
            style={{ marginTop: 40, paddingTop: 24, borderTopWidth: 1, borderTopColor: c.border }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <Ionicons name="book-outline" size={20} color={c.accent} />
              <Txt size={18} weight="900">
                Related Articles
              </Txt>
            </View>
            <View style={{ gap: 12 }}>
              {related.map((r) => (
                <Card
                  key={r.id}
                  onPress={() => goto(r.id)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}
                >
                  <Txt size={14} weight="700" numberOfLines={1} style={{ flex: 1 }}>
                    {r.title}
                  </Txt>
                  <Ionicons name="chevron-forward" size={16} color={c.muted} />
                </Card>
              ))}
            </View>
          </View>
        ) : null}
        <Button
          variant="secondary"
          icon="arrow-back"
          title="Back to Help Center"
          onPress={() => nav.navigate("Help")}
          style={{ marginTop: 32 }}
        />
      </ScrollView>
    </Screen>
  );
}
