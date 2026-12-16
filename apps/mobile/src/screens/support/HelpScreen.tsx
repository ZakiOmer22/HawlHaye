import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ScrollViewInstance,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SupportApi } from "../../api/support";
import { Button, Card, Empty, ErrorState, Loading, Screen, Txt } from "../../components/ui";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { errMsg, openUrl, useNav } from "./common";
import { HtmlContent } from "./HtmlContent";
import { helpIcon, isHttpUrl, safeEmbedUrl, type HelpCategory } from "./helpData";

function Highlight({
  text,
  query,
  size,
  weight,
}: {
  text: string;
  query: string;
  size: number;
  weight: "700" | "900";
}) {
  const { palette: c } = usePrefs();
  const q = query.trim();
  const idx = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return (
    <Txt size={size} weight={weight}>
      {idx === -1 ? (
        text
      ) : (
        <>
          {text.slice(0, idx)}
          <Txt
            size={size}
            weight={weight}
            color={c.accent}
            style={{ backgroundColor: alpha(c.accent, 0.25) }}
          >
            {text.slice(idx, idx + q.length)}
          </Txt>
          {text.slice(idx + q.length)}
        </>
      )}
    </Txt>
  );
}

export function HelpScreen() {
  const { palette: c } = usePrefs();
  const nav = useNav();
  const [categories, setCategories] = useState<HelpCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [active, setActive] = useState("");
  const [feedback, setFeedback] = useState<Record<string, "yes" | "no">>({});
  const scroller = useRef<ScrollViewInstance>(null);
  const offsets = useRef<Record<string, number>>({});

  const load = useCallback(async (pull: boolean) => {
    if (pull) setRefreshing(true);
    try {
      const r = await SupportApi.help();
      setCategories(r);
      setError(null);
      if (!pull && r.length > 0) {
        setExpanded(new Set([r[0].slug]));
        setActive(r[0].slug);
      }
    } catch (e) {
      setError(errMsg(e, "Failed to load help center"));
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    void load(false);
  }, [load]);

  const q = query.trim().toLowerCase();
  const isSearching = q !== "";
  const results = useMemo(() => {
    if (!categories) return [];
    return categories
      .map((cat) => {
        const titleMatches = cat.name.toLowerCase().includes(q);
        const matching = q
          ? cat.articles.filter(
              (a) => a.title.toLowerCase().includes(q) || a.content.toLowerCase().includes(q),
            )
          : cat.articles;
        return { cat, titleMatches, matching, hasMatch: !q || titleMatches || matching.length > 0 };
      })
      .filter((r) => r.hasMatch);
  }, [categories, q]);

  if (!categories && !error) return <Loading />;
  if (!categories)
    return (
      <Screen>
        <ErrorState message={error ?? ""} onRetry={() => void load(false)} />
      </Screen>
    );

  const allExpanded = expanded.size === categories.length;
  const toggle = (slug: string) =>
    setExpanded((p) => {
      const n = new Set(p);
      if (n.has(slug)) n.delete(slug);
      else n.add(slug);
      return n;
    });
  const jump = (slug: string) => {
    setActive(slug);
    setExpanded((p) => new Set(p).add(slug));
    const y = offsets.current[slug];
    if (y !== undefined) scroller.current?.scrollTo({ y, animated: true });
  };

  return (
    <Screen pad={false}>
      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 184, gap: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={c.accent}
          />
        }
      >
        <View style={{ alignItems: "center", paddingTop: 8 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 24,
              backgroundColor: c.panel,
              borderColor: c.border,
              borderWidth: 1,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 16,
            }}
          >
            <Ionicons name="help-buoy-outline" size={32} color={c.accent} />
          </View>
          <Txt size={30} weight="900" tracking={-0.025} align="center">
            How can we{" "}
            <Txt size={30} weight="900" color={c.accent}>
              help
            </Txt>{" "}
            you?
          </Txt>
          <Txt
            size={14}
            color={c.secondary}
            align="center"
            style={{ marginTop: 12, marginBottom: 20 }}
          >
            Search for guides, watch training videos, and master the HAWLHAYE platform.
          </Txt>
          <View style={{ width: "100%", justifyContent: "center" }}>
            <Ionicons
              name="search"
              size={20}
              color={c.muted}
              style={{ position: "absolute", start: 16, zIndex: 1 }}
            />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search for guides, features, or keywords..."
              placeholderTextColor={c.faint}
              accessibilityLabel="Search help articles"
              style={{
                backgroundColor: c.panel,
                borderColor: c.border,
                borderWidth: 1,
                borderRadius: 16,
                paddingVertical: 14,
                paddingStart: 46,
                paddingEnd: 48,
                fontSize: 15,
                color: c.primary,
              }}
            />
            {query ? (
              <Pressable
                onPress={() => setQuery("")}
                accessibilityLabel="Clear search"
                style={{ position: "absolute", end: 8, padding: 10 }}
              >
                <Ionicons name="close" size={18} color={c.muted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {error ? <ErrorState message={error} onRetry={() => void load(true)} /> : null}

        <View
          style={{
            backgroundColor: c.panel,
            borderColor: c.border,
            borderWidth: 1,
            borderRadius: 16,
            padding: 8,
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {categories.map((cat) => {
              const on = active === cat.slug;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => jump(cat.slug)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    minHeight: 44,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: on ? alpha(c.accent, 0.1) : "transparent",
                    borderWidth: 1,
                    borderColor: on ? alpha(c.accent, 0.3) : "transparent",
                  }}
                >
                  <Ionicons name={helpIcon(cat.icon)} size={16} color={on ? c.accent : c.muted} />
                  <Txt size={14} weight="700" color={on ? c.accent : c.secondary}>
                    {cat.name}
                  </Txt>
                  <View
                    style={{
                      backgroundColor: on ? alpha(c.accent, 0.2) : c.app,
                      borderRadius: 999,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                    }}
                  >
                    <Txt size={10} weight="700" color={on ? c.accent : c.muted}>
                      {cat.articles.length}
                    </Txt>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {!isSearching && categories.length > 0 ? (
          <View
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="sparkles-outline" size={16} color={c.accent} />
              <Txt size={14} weight="800" upper tracking={0.05} color={c.secondary}>
                All Sections
              </Txt>
            </View>
            <Pressable
              onPress={() =>
                setExpanded(allExpanded ? new Set() : new Set(categories.map((x) => x.slug)))
              }
              style={{ padding: 8 }}
            >
              <Txt size={12} weight="700" color={c.accent}>
                {allExpanded ? "Collapse All" : "Expand All"}
              </Txt>
            </Pressable>
          </View>
        ) : null}

        {results.length === 0 ? (
          <Empty
            icon="search-outline"
            title="No results found"
            subtitle={`We couldn't find anything matching "${query}"`}
            action={<Button small icon="close" title="Clear Search" onPress={() => setQuery("")} />}
          />
        ) : (
          results.map(({ cat, titleMatches, matching }) => {
            const isOpen = isSearching || expanded.has(cat.slug);
            const visible = isSearching && !titleMatches ? matching : cat.articles;
            return (
              <View
                key={cat.id}
                onLayout={(e) => {
                  offsets.current[cat.slug] = e.nativeEvent.layout.y;
                }}
                style={{
                  backgroundColor: c.panel,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: isOpen ? alpha(c.accent, 0.4) : c.border,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => !isSearching && toggle(cat.slug)}
                  disabled={isSearching}
                  accessibilityState={{ expanded: isOpen }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}
                >
                  <View
                    style={{
                      padding: 12,
                      borderRadius: 16,
                      borderWidth: 1,
                      backgroundColor: isOpen ? alpha(c.accent, 0.1) : c.app,
                      borderColor: isOpen ? alpha(c.accent, 0.3) : c.border,
                    }}
                  >
                    <Ionicons
                      name={helpIcon(cat.icon)}
                      size={22}
                      color={isOpen ? c.accent : c.muted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Highlight text={cat.name} query={query} size={16} weight="900" />
                    <Txt size={12} muted style={{ marginTop: 4 }}>
                      {cat.articles.length} {cat.articles.length === 1 ? "article" : "articles"}
                    </Txt>
                  </View>
                  {!isSearching ? (
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        backgroundColor: c.app,
                        borderColor: c.border,
                        borderWidth: 1,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Ionicons
                        name={isOpen ? "chevron-up" : "chevron-down"}
                        size={20}
                        color={c.muted}
                      />
                    </View>
                  ) : null}
                </Pressable>
                {isOpen ? (
                  <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: c.border,
                        paddingTop: 20,
                        gap: 24,
                      }}
                    >
                      {visible.map((a) => (
                        <View key={a.id} style={{ gap: 12 }}>
                          <Highlight text={a.title} query={query} size={16} weight="700" />
                          {a.videoUrl && safeEmbedUrl(a.videoUrl) ? (
                            <Button
                              variant="secondary"
                              small
                              icon="play-circle-outline"
                              title="Watch video"
                              onPress={() => openUrl(a.videoUrl as string)}
                            />
                          ) : a.videoUrl && /^https?:\/\//i.test(a.videoUrl) ? (
                            <Pressable onPress={() => openUrl(a.videoUrl as string)}>
                              <Txt size={14} weight="700" color={c.accent}>
                                Watch video
                              </Txt>
                            </Pressable>
                          ) : null}
                          <HtmlContent html={a.content} />
                          {isHttpUrl(a.fileUrl) ? (
                            <Button
                              variant="secondary"
                              small
                              icon="document-text-outline"
                              title="Download Attached Document"
                              onPress={() => void Linking.openURL(a.fileUrl as string)}
                            />
                          ) : null}
                          <Pressable
                            onPress={() =>
                              nav.navigate("HelpArticle", { category: cat.slug, articleId: a.id })
                            }
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 8,
                              minHeight: 44,
                              borderRadius: 12,
                              backgroundColor: alpha(c.accent, 0.1),
                              borderWidth: 1,
                              borderColor: alpha(c.accent, 0.3),
                            }}
                          >
                            <Ionicons name="book-outline" size={16} color={c.accent} />
                            <Txt size={14} weight="700" color={c.accent}>
                              Read full article
                            </Txt>
                            <Ionicons name="arrow-forward" size={16} color={c.accent} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                    {!isSearching ? (
                      <View
                        style={{
                          marginTop: 20,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: c.border,
                          backgroundColor: alpha(c.app, 0.5),
                          padding: 12,
                        }}
                      >
                        {feedback[cat.id] ? (
                          <Txt size={14} weight="700" color={c.secondary}>
                            Thanks for your feedback!
                          </Txt>
                        ) : (
                          <>
                            <Txt size={13} weight="700" color={c.secondary} style={{ flex: 1 }}>
                              Was this section helpful?
                            </Txt>
                            <View style={{ flexDirection: "row", gap: 8 }}>
                              {(["yes", "no"] as const).map((v) => (
                                <Pressable
                                  key={v}
                                  accessibilityLabel={v === "yes" ? "Yes" : "No"}
                                  onPress={() => setFeedback((p) => ({ ...p, [cat.id]: v }))}
                                  style={{
                                    width: 44,
                                    height: 44,
                                    borderRadius: 8,
                                    backgroundColor: c.panel,
                                    borderColor: c.border,
                                    borderWidth: 1,
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  <Ionicons
                                    name={v === "yes" ? "thumbs-up-outline" : "thumbs-down-outline"}
                                    size={16}
                                    color={c.muted}
                                  />
                                </Pressable>
                              ))}
                            </View>
                          </>
                        )}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        <Card style={{ alignItems: "center", gap: 16, padding: 24, marginTop: 8 }}>
          <Txt size={20} weight="900">
            Still need help?
          </Txt>
          <Txt size={14} color={c.secondary} align="center">
            If you can't find the answer here, our support team is ready to assist you.
          </Txt>
          <Button
            icon="mail-outline"
            title="Contact Support"
            onPress={() => void Linking.openURL("mailto:support@cecit.edu.so")}
            style={{ alignSelf: "stretch" }}
          />
        </Card>
      </ScrollView>
    </Screen>
  );
}
