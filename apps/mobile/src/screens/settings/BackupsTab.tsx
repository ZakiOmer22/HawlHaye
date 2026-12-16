import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { ApiError } from "../../api/client";
import { Banner, Button, Card, Loading, Txt } from "../../components/ui";
import {
  downloadFile,
  SettingsApi,
  type BackupCheck,
  type BackupFile,
  type Backups,
} from "../../api/settings";

const fmtSize = (b: number) =>
  b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;

function InfoCard({
  icon,
  title,
  value,
  help,
  ltr,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value: string;
  help?: string;
  ltr?: boolean;
}) {
  const { palette: c } = usePrefs();
  return (
    <View
      style={{
        padding: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.panelHover,
        marginTop: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name={icon} size={14} color={c.accent} />
        <Txt size={12} weight="800" tracking={0.1} upper color={c.accent}>
          {title}
        </Txt>
      </View>
      <Txt
        size={14}
        weight="700"
        style={{ marginTop: 4, writingDirection: ltr ? "ltr" : undefined }}
      >
        {value}
      </Txt>
      {help ? (
        <Txt size={12} color={c.secondary} style={{ marginTop: 2 }}>
          {help}
        </Txt>
      ) : null}
    </View>
  );
}

export function BackupsTab() {
  const { palette: c, t } = usePrefs();
  const [data, setData] = useState<Backups | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "danger"; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<Record<string, BackupCheck | "busy">>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await SettingsApi.backups());
    } catch (e) {
      setMsg({ kind: "danger", text: e instanceof ApiError ? e.message : t("bak.err.load") });
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function backupNow() {
    setRunning(true);
    setMsg(null);
    try {
      setData(await SettingsApi.backupNow());
      setMsg({ kind: "ok", text: t("bak.done") });
    } catch (e) {
      setMsg({ kind: "danger", text: e instanceof ApiError ? e.message : t("bak.err.run") });
    } finally {
      setRunning(false);
    }
  }

  async function check(f: BackupFile) {
    const k = f.day + f.name;
    setChecks((s) => ({ ...s, [k]: "busy" }));
    try {
      const r = await SettingsApi.verifyBackup(f.day, f.name);
      setChecks((s) => ({ ...s, [k]: r }));
    } catch (e) {
      setChecks((s) => ({
        ...s,
        [k]: { ok: false, detail: e instanceof ApiError ? e.message : t("bak.err.check") },
      }));
    }
  }

  async function get(f: BackupFile) {
    const ok = await downloadFile(SettingsApi.backupPath(f), f.name);
    if (!ok) setMsg({ kind: "danger", text: t("bak.err.download") });
  }

  const ok = data?.status === "ok";
  const title = !data
    ? t("common.loading")
    : data.status === "ok"
      ? t("bak.status.ok", { hours: data.ageHours ?? 0 })
      : data.status === "stale"
        ? t("bak.status.stale", { hours: data.ageHours ?? 0 })
        : t("bak.status.none");

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <Txt size={14} color={c.secondary} style={{ flex: 1 }}>
          {t("bak.subtitle")}
        </Txt>
        <Button
          small
          variant="secondary"
          icon="refresh"
          title={t("common.refresh")}
          busy={loading}
          onPress={() => void load()}
        />
      </View>
      {msg ? <Banner tone={msg.kind}>{msg.text}</Banner> : null}

      {!data && loading ? <Loading /> : null}

      <Card>
        <View style={{ alignItems: "center", gap: 8 }}>
          <Ionicons
            name={ok ? "checkmark-circle" : "alert-circle"}
            size={40}
            color={ok ? c.emerald : c.amber}
          />
          <Txt size={20} weight="800" align="center">
            {title}
          </Txt>
          <Txt size={14} color={c.secondary} align="center">
            {t("bak.hero.text")}
          </Txt>
          <Button
            icon="cloud-upload-outline"
            title={running ? t("bak.running") : t("bak.now")}
            busy={running}
            disabled={!data}
            onPress={() => void backupNow()}
            style={{ alignSelf: "stretch", marginTop: 8 }}
          />
        </View>
        {data ? (
          <>
            <InfoCard
              icon={data.encryptionConfigured ? "lock-closed-outline" : "lock-open-outline"}
              title={t("bak.card.encryption")}
              value={data.encryptionConfigured ? t("bak.enc.on") : t("bak.enc.off")}
              help={data.encryptionConfigured ? undefined : t("bak.enc.help")}
            />
            <InfoCard
              icon="time-outline"
              title={t("bak.card.schedule")}
              value={t("bak.schedule.value")}
              help={
                data.nextRun
                  ? t("bak.schedule.next", { when: new Date(data.nextRun).toLocaleString() })
                  : t("bak.schedule.help")
              }
            />
            <InfoCard
              icon="folder-open-outline"
              title={t("bak.card.where")}
              value={data.dir}
              help={t("bak.where.help")}
              ltr
            />
          </>
        ) : null}
      </Card>

      <View style={{ height: 16 }} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Ionicons name="server-outline" size={18} color={c.accent} />
          <Txt size={18} weight="800">
            {t("bak.files")}
          </Txt>
        </View>
        {data && data.files.length === 0 ? (
          <Txt size={14} color={c.secondary}>
            {t("bak.empty")}
          </Txt>
        ) : null}
        {data?.files.map((f, i) => {
          const k = f.day + f.name;
          const ch = checks[k];
          return (
            <View
              key={k}
              style={{
                paddingVertical: 12,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: c.border,
                gap: 8,
              }}
            >
              <Txt size={14} weight="700" selectable style={{ writingDirection: "ltr" }}>
                {f.name}
              </Txt>
              <Txt size={12} color={c.secondary}>
                {t(`bak.kind.${f.kind}` as "bak.kind.database")} · {fmtSize(f.sizeBytes)} ·{" "}
                {new Date(f.modifiedAt).toLocaleString()} ·{" "}
                {f.encrypted ? t("bak.encrypted") : t("bak.plain")} ·{" "}
                {t(`bak.source.${f.source}` as "bak.source.app")}
              </Txt>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  small
                  variant="secondary"
                  icon="shield-checkmark-outline"
                  title={t("bak.check")}
                  busy={ch === "busy"}
                  onPress={() => void check(f)}
                />
                <Button
                  small
                  variant="secondary"
                  icon="download-outline"
                  title={t("bak.download")}
                  onPress={() => void get(f)}
                />
              </View>
              {ch && ch !== "busy" ? (
                <View
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: alpha(ch.ok ? c.emerald : c.redSoft, 0.4),
                    backgroundColor: alpha(ch.ok ? c.emerald : c.redSoft, 0.1),
                  }}
                >
                  <Txt size={12} weight="700" color={ch.ok ? c.emerald : c.red}>
                    {ch.ok ? t("bak.check.ok") : t("bak.check.bad")}:{" "}
                    <Txt size={12} color={ch.ok ? c.emerald : c.red}>
                      {ch.detail}
                    </Txt>
                  </Txt>
                </View>
              ) : null}
            </View>
          );
        })}
        {data && data.logTail.length > 0 ? (
          <LogBox title={t("bak.log")} text={data.logTail.join("\n")} />
        ) : null}
      </Card>

      <View style={{ height: 16 }} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Ionicons name="shield-checkmark-outline" size={18} color={c.accent} />
          <Txt size={18} weight="800">
            {t("bak.how.title")}
          </Txt>
        </View>
        {(["bak.how.1", "bak.how.2", "bak.how.3", "bak.how.4"] as const).map((k, i) => (
          <Txt key={k} size={14} color={c.secondary} style={{ marginBottom: 6 }}>
            {i + 1}. {t(k)}
          </Txt>
        ))}
      </Card>

      <View style={{ height: 16 }} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Ionicons name="terminal-outline" size={18} color={c.accent} />
          <Txt size={18} weight="800">
            {t("bak.restore.title")}
          </Txt>
        </View>
        <Txt size={14} color={c.secondary}>
          {t("bak.restore.desc")}
        </Txt>
        <ScrollView
          horizontal
          style={{ marginVertical: 12, borderRadius: 8, backgroundColor: c.panelHover }}
        >
          <Txt size={12} style={{ padding: 12, writingDirection: "ltr" }} selectable>
            {"node scripts/restore-backup.mjs <file> --to <postgres-url> --key <key>"}
          </Txt>
        </ScrollView>
        <Txt size={12} color={c.secondary}>
          {t("bak.restore.note")}
        </Txt>
      </Card>
    </View>
  );
}

export function LogBox({ title, text }: { title: string; text: string }) {
  const { palette: c } = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <View
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.panelHover,
      }}
    >
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 28,
        }}
      >
        <Txt size={14} weight="700" color={c.secondary}>
          {title}
        </Txt>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={c.muted} />
      </Pressable>
      {open ? (
        <ScrollView
          style={{
            maxHeight: 200,
            marginTop: 8,
            borderRadius: 12,
            backgroundColor: "rgba(0,0,0,0.8)",
          }}
          nestedScrollEnabled
        >
          <Txt
            size={11}
            color="#86EFAC"
            selectable
            style={{ padding: 12, writingDirection: "ltr" }}
          >
            {text}
          </Txt>
        </ScrollView>
      ) : null}
    </View>
  );
}
