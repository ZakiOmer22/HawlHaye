import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Api } from "../../api/endpoints";
import type { SearchResult } from "../../api/types";
import { Card, Screen, Spinner, Txt } from "../../components/ui";
import { usePrefs } from "../../prefs";
import { SearchBar, useDebounced, useNav } from "./common";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt size={10} weight="800" tracking={0.08} upper muted style={{ paddingHorizontal: 4 }}>
        {title}
      </Txt>
      <Card style={{ padding: 4 }}>{children}</Card>
    </View>
  );
}

export function SearchScreen() {
  const { palette: c } = usePrefs();
  const nav = useNav();
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 300);
  const [results, setResults] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (debounced.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Api.search(debounced)
      .then((r) => {
        if (!cancelled) setResults(r);
      })
      .catch(() => {
        if (!cancelled) setResults(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const hasResults =
    !!results &&
    (results.tasks.length > 0 || results.users.length > 0 || results.offices.length > 0);

  const rowStyle = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
  };

  return (
    <Screen pad={false}>
      <View style={{ padding: 16, gap: 12 }}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search tasks, users, or offices..."
        />
        {loading ? <Spinner size="small" /> : null}
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: 0, paddingBottom: 184, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {!results && query.length >= 2 && !loading ? (
          <Txt size={14} muted align="center" style={{ padding: 32 }}>
            No results found.
          </Txt>
        ) : null}
        {!results && query.length < 2 ? (
          <Txt size={14} muted align="center" style={{ padding: 32 }}>
            Type at least 2 characters to search...
          </Txt>
        ) : null}
        {results && !hasResults && !loading ? (
          <Txt size={14} muted align="center" style={{ padding: 32 }}>
            No results found.
          </Txt>
        ) : null}
        {results && results.tasks.length > 0 ? (
          <Group title="Tasks">
            {results.tasks.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => nav.navigate("TaskDetail", { id: x.id })}
                accessibilityRole="button"
                style={rowStyle}
              >
                <Ionicons name="document-text-outline" size={16} color={c.accent} />
                <Txt size={14} numberOfLines={1} style={{ flex: 1 }}>
                  {x.title}
                </Txt>
                <Txt size={10} muted>
                  {x.code}
                </Txt>
              </Pressable>
            ))}
          </Group>
        ) : null}
        {results && results.users.length > 0 ? (
          <Group title="Users">
            {results.users.map((u) => (
              <Pressable
                key={u.id}
                onPress={() => nav.navigate("Users")}
                accessibilityRole="button"
                style={rowStyle}
              >
                <Ionicons name="person-outline" size={16} color={c.blue} />
                <View style={{ flex: 1 }}>
                  <Txt size={14} numberOfLines={1}>
                    {u.fullName}
                  </Txt>
                  <Txt size={12} muted numberOfLines={1}>
                    {u.email}
                  </Txt>
                </View>
              </Pressable>
            ))}
          </Group>
        ) : null}
        {results && results.offices.length > 0 ? (
          <Group title="Offices">
            {results.offices.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => nav.navigate("Offices")}
                accessibilityRole="button"
                style={rowStyle}
              >
                <Ionicons name="business-outline" size={16} color={c.violet} />
                <Txt size={14} numberOfLines={1} style={{ flex: 1 }}>
                  {o.name}
                </Txt>
                <Txt size={10} weight="700" upper muted>
                  {o.type}
                </Txt>
              </Pressable>
            ))}
          </Group>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
