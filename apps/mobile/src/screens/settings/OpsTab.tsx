import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { data as apiData, ApiError } from "../../api/client";
import { Banner, Button, Field, Txt } from "../../components/ui";
import { SectionHeader } from "./shared";

type Check = { id: string; label: string; status: "ok" | "warn" | "fail"; detail: string };
type Diag = {
  checkedAt: string;
  runtime: { node: string; uptimeSeconds: number; rssMb: number; load1: number; cpus: number };
  checks: Check[];
  summary: { ok: number; warn: number; fail: number };
};
type Upd = {
  id: string;
  version: string;
  title: string;
  body: string;
  kind: string;
  stage: "DRAFT" | "SANDBOX" | "LIVE";
};
const NEXT: Record<Upd["stage"], { to: Upd["stage"]; label: string } | null> = {
  DRAFT: { to: "SANDBOX", label: "Send to sandbox" },
  SANDBOX: { to: "LIVE", label: "Release to everyone" },
  LIVE: null,
};

/** eALIF only: server diagnostics and the staged update feed. */
export function OpsTab() {
  const { palette: c } = usePrefs();
  const [diag, setDiag] = useState<Diag | null>(null);
  const [updates, setUpdates] = useState<Upd[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const fail = (e: unknown) =>
    setError(e instanceof ApiError ? e.message : "Something went wrong.");
  const runDiag = useCallback(async () => {
    setRunning(true);
    try {
      setDiag(await apiData<Diag>("/admin/ops/diagnostics"));
      setError(null);
    } catch (e) {
      fail(e);
    } finally {
      setRunning(false);
    }
  }, []);
  const loadUpdates = useCallback(async () => {
    try {
      setUpdates(await apiData<Upd[]>("/admin/ops/updates"));
    } catch (e) {
      fail(e);
    }
  }, []);
  useEffect(() => {
    void runDiag();
    void loadUpdates();
  }, [runDiag, loadUpdates]);

  const create = async () => {
    try {
      await apiData("/admin/ops/updates", {
        method: "POST",
        body: { version, title, body, kind: "patch" },
      });
      setVersion("");
      setTitle("");
      setBody("");
      await loadUpdates();
    } catch (e) {
      fail(e);
    }
  };
  const move = (u: Upd, stage: Upd["stage"]) => {
    const go = async () => {
      try {
        await apiData(`/admin/ops/updates/${u.id}`, { method: "PATCH", body: { stage } });
        await loadUpdates();
      } catch (e) {
        fail(e);
      }
    };
    if (stage === "LIVE")
      Alert.alert("Release to everyone?", "Every organisation will see this now.", [
        { text: "Cancel", style: "cancel" },
        { text: "Release", onPress: () => void go() },
      ]);
    else void go();
  };

  const icon = (s: Check["status"]) =>
    s === "ok"
      ? ({ name: "checkmark-circle", color: "#10B981" } as const)
      : s === "warn"
        ? ({ name: "warning", color: c.accent } as const)
        : ({ name: "close-circle", color: "#EF4444" } as const);

  return (
    <View style={{ gap: 12 }}>
      <SectionHeader
        title="Operations"
        desc="eALIF only. Server diagnostics and staged updates for every organisation."
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <Button
        title={running ? "Checking…" : "Run checks"}
        icon="refresh"
        onPress={() => void runDiag()}
        busy={running}
      />
      {!diag && running ? <ActivityIndicator color={c.accent} /> : null}
      {diag ? (
        <>
          <Txt size={12} muted>
            Passing {diag.summary.ok} · Warnings {diag.summary.warn} · Failing {diag.summary.fail} ·
            Node {diag.runtime.node} · {diag.runtime.rssMb} MB · load {diag.runtime.load1}
          </Txt>
          {diag.checks.map((k) => {
            const i = icon(k.status);
            return (
              <View
                key={k.id}
                style={{
                  flexDirection: "row",
                  gap: 10,
                  padding: 12,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: alpha(c.accent, 0.25),
                  backgroundColor: alpha(c.accent, 0.04),
                }}
              >
                <Ionicons name={i.name} size={20} color={i.color} />
                <View style={{ flex: 1 }}>
                  <Txt size={14} weight="700">
                    {k.label}
                  </Txt>
                  <Txt size={12} muted>
                    {k.detail}
                  </Txt>
                </View>
              </View>
            );
          })}
        </>
      ) : null}

      <Txt size={12} weight="800" tracking={0.2} upper color={c.accent} style={{ marginTop: 10 }}>
        Updates & patches
      </Txt>
      <Field
        label="Version"
        value={version}
        onChangeText={setVersion}
        placeholder="6.1.1"
        autoCapitalize="none"
      />
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Short title" />
      <Field
        label="What changed"
        value={body}
        onChangeText={setBody}
        multiline
        placeholder="In plain words"
      />
      <Button
        title="Save as draft"
        onPress={() => void create()}
        disabled={!version.trim() || title.trim().length < 3 || body.trim().length < 3}
      />
      {updates.map((u) => (
        <View
          key={u.id}
          style={{
            padding: 12,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: alpha(c.accent, 0.25),
            gap: 4,
          }}
        >
          <Txt size={11} weight="800" color={c.accent}>
            {u.stage} · v{u.version} · {u.kind}
          </Txt>
          <Txt size={14} weight="700">
            {u.title}
          </Txt>
          <Txt size={13} muted>
            {u.body}
          </Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
            {NEXT[u.stage] ? (
              <Button
                small
                title={NEXT[u.stage]!.label}
                onPress={() => move(u, NEXT[u.stage]!.to)}
              />
            ) : null}
            {u.stage !== "DRAFT" ? (
              <Button
                small
                variant="secondary"
                title="Back to draft"
                onPress={() => move(u, "DRAFT")}
              />
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}
