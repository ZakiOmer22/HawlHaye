import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { ApiError } from "../../api/client";
import { Banner, Button, Card, Chip, Pill, Txt } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import {
  DEFAULT_STYLE,
  SettingsApi,
  downloadFile,
  type RunDetail,
  type RunSummary,
  type ScanArea,
  type ScanResult,
  type ScanStatus,
  type ReportStyle,
  type Template,
} from "../../api/settings";
import { LogBox } from "./BackupsTab";
import { ReportDesigner } from "./ReportDesigner";
import { Label, TextField } from "./shared";

type Sub = "run" | "design" | "history";
type Filter = "all" | "problems" | "passed";
const ORDER: ScanStatus[] = ["FAIL", "WARN", "INFO", "PASS", "SKIP"];

export function SecurityCheckTab() {
  const { palette: c, t } = usePrefs();
  const [sub, setSub] = useState<Sub>("run");
  const [areas, setAreas] = useState<ScanArea[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("Security Check-up Report");
  const [organization, setOrganization] = useState("HAWLHAYE");
  const [preparedBy, setPreparedBy] = useState("");
  const [notes, setNotes] = useState("");
  const [style, setStyle] = useState<ReportStyle>(DEFAULT_STYLE);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [current, setCurrent] = useState<RunDetail | null>(null);
  const [starting, setStarting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [dlTemplate, setDlTemplate] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "danger"; text: string } | null>(null);

  const tr = (key: string, fallback: string) => {
    const v = (t as (k: never) => string)(key as never);
    return v === key ? fallback : v;
  };
  const areaLabel = (id: string, label?: string) => tr(`sec.area.${id}`, label ?? id);

  const loadRuns = useCallback(async () => {
    try {
      setRuns(await SettingsApi.scans());
    } catch {
      /* non-fatal */
    }
  }, []);
  const loadTemplates = useCallback(async () => {
    try {
      setTemplates(await SettingsApi.templates());
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const a = await SettingsApi.areas();
        setAreas(a);
        setSelected(new Set(a.map((x) => x.id)));
      } catch (e) {
        setMsg({ kind: "danger", text: e instanceof ApiError ? e.message : t("sec.err.load") });
      }
    })();
    void loadRuns();
    void loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = useCallback(
    async (id: string) => {
      try {
        const d = await SettingsApi.scan(id);
        setCurrent(d);
        return d;
      } catch (e) {
        setMsg({ kind: "danger", text: e instanceof ApiError ? e.message : t("sec.err.run") });
        return null;
      }
    },
    [t],
  );

  useEffect(() => {
    if (!current || current.status !== "running") return;
    const timer = setInterval(async () => {
      const d = await open(current.id);
      if (d && d.status !== "running") void loadRuns();
    }, 1200);
    return () => clearInterval(timer);
  }, [current, open, loadRuns]);

  async function start() {
    setMsg(null);
    setStarting(true);
    try {
      const r = await SettingsApi.startScan({
        areas: [...selected],
        title,
        organization,
        preparedBy,
        notes,
        style,
      });
      setFilter("all");
      setDlTemplate("");
      await open(r.id);
      void loadRuns();
    } catch (e) {
      setMsg({ kind: "danger", text: e instanceof ApiError ? e.message : t("sec.err.start") });
    } finally {
      setStarting(false);
    }
  }

  async function download(id: string, tpl = "") {
    const ok = await downloadFile(SettingsApi.reportPath(id, tpl), "HAWLHAYE-security-report.docx");
    if (!ok) setMsg({ kind: "danger", text: t("sec.err.report") });
  }

  const running = current?.status === "running";
  const statusLabel = (s: RunSummary["status"]) => t(`sec.status.${s}` as "sec.status.done");

  const verdict = useMemo(() => {
    if (!current || current.status === "running") return null;
    const { fail, warn, pass } = current.counts;
    const total = pass + fail + warn;
    const score = total ? Math.round((pass / total) * 100) : 100;
    if (current.status === "failed") return { level: "bad" as const, score };
    return {
      level: fail > 0 ? ("bad" as const) : warn > 0 ? ("warn" as const) : ("good" as const),
      score,
    };
  }, [current]);

  const grouped = useMemo(() => {
    if (!current) return [];
    const shown = current.results.filter((r) =>
      filter === "all"
        ? true
        : filter === "problems"
          ? r.status === "FAIL" || r.status === "WARN" || r.status === "INFO"
          : r.status === "PASS",
    );
    const by = new Map<string, ScanResult[]>();
    for (const r of shown) by.set(r.area, [...(by.get(r.area) ?? []), r]);
    return [...by.entries()].map(([area, rows]) => ({
      area,
      rows: [...rows].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)),
    }));
  }, [current, filter]);

  const chipColor: Record<ScanStatus, string> = {
    PASS: c.emerald,
    FAIL: c.red,
    WARN: c.amber,
    INFO: c.blue,
    SKIP: c.slate,
  };
  const vColor =
    verdict?.level === "good" ? c.emerald : verdict?.level === "warn" ? c.amber : c.red;
  const vIcon: keyof typeof Ionicons.glyphMap =
    verdict?.level === "good"
      ? "shield-checkmark"
      : verdict?.level === "warn"
        ? "shield-half"
        : "close-circle";

  return (
    <View>
      <Txt size={14} color={c.secondary} style={{ marginBottom: 12 }}>
        {t("sec.subtitle")}
      </Txt>
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
        <Chip label={t("sec.tab.run")} active={sub === "run"} onPress={() => setSub("run")} />
        <Chip
          label={t("sec.tab.design")}
          active={sub === "design"}
          onPress={() => setSub("design")}
        />
        <Chip
          label={t("sec.tab.history")}
          active={sub === "history"}
          onPress={() => setSub("history")}
        />
      </View>
      {msg ? <Banner tone={msg.kind}>{msg.text}</Banner> : null}

      {sub === "run" ? (
        <View style={{ gap: 16 }}>
          <Card>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <Txt size={16} weight="800" style={{ flex: 1 }}>
                {t("sec.step1")}
              </Txt>
              <Pressable hitSlop={8} onPress={() => setSelected(new Set(areas.map((a) => a.id)))}>
                <Txt size={12} weight="700" color={c.accent}>
                  {t("sec.selectAll")}
                </Txt>
              </Pressable>
              <View style={{ width: 12 }} />
              <Pressable hitSlop={8} onPress={() => setSelected(new Set())}>
                <Txt size={12} weight="700" color={c.accent}>
                  {t("sec.selectNone")}
                </Txt>
              </Pressable>
            </View>
            <View style={{ gap: 8 }}>
              {areas.map((a) => {
                const on = selected.has(a.id);
                return (
                  <Pressable
                    key={a.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      const n = new Set(selected);
                      if (on) n.delete(a.id);
                      else n.add(a.id);
                      setSelected(n);
                    }}
                    style={{
                      flexDirection: "row",
                      gap: 12,
                      padding: 12,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.1) : c.panelHover,
                    }}
                  >
                    <Ionicons
                      name={on ? "checkbox" : "square-outline"}
                      size={22}
                      color={on ? c.accent : c.muted}
                    />
                    <View style={{ flex: 1 }}>
                      <Txt size={14} weight="800">
                        {areaLabel(a.id, a.label)}
                      </Txt>
                      <Txt size={12} color={c.secondary}>
                        {tr(`sec.areaHelp.${a.id}`, "")}
                      </Txt>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          <Card>
            <Txt size={16} weight="800" style={{ marginBottom: 12 }}>
              {t("sec.step2")}
            </Txt>
            <Label>{t("sec.field.title")}</Label>
            <TextField
              value={title}
              onChangeText={setTitle}
              maxLength={120}
              style={{ marginBottom: 12 }}
            />
            <Label>{t("sec.field.org")}</Label>
            <TextField
              value={organization}
              onChangeText={setOrganization}
              maxLength={120}
              style={{ marginBottom: 12 }}
            />
            <Label>{t("sec.field.preparedBy")}</Label>
            <TextField
              value={preparedBy}
              onChangeText={setPreparedBy}
              maxLength={120}
              style={{ marginBottom: 12 }}
            />
            <Label>{t("sec.field.notes")}</Label>
            <TextField
              value={notes}
              onChangeText={setNotes}
              maxLength={4000}
              multiline
              style={{ marginBottom: 12 }}
            />
            <View
              style={{
                gap: 8,
                padding: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.panelHover,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="color-palette-outline" size={16} color={c.accent} />
                <Txt size={14} style={{ flex: 1 }}>
                  {t("sec.reportLook")}:{" "}
                  <Txt size={14} weight="800">
                    {templates.find((x) => x.id === templateId)?.name ?? t("sec.template.default")}
                  </Txt>
                </Txt>
              </View>
              <View style={{ flexDirection: "row" }}>
                <SelectField
                  value={templateId}
                  onChange={(id) => {
                    setTemplateId(id);
                    const f = templates.find((x) => x.id === id);
                    setStyle(f ? f.style : DEFAULT_STYLE);
                  }}
                  options={[
                    { value: "", label: t("sec.template.default") },
                    ...templates.map((x) => ({ value: x.id, label: x.name })),
                  ]}
                />
              </View>
              <Button
                small
                variant="secondary"
                title={t("sec.customize")}
                onPress={() => setSub("design")}
              />
            </View>
          </Card>

          <Card>
            <Txt size={16} weight="800" style={{ marginBottom: 12 }}>
              {t("sec.step3")}
            </Txt>
            <Button
              icon="play"
              title={running ? t("sec.run.running") : t("sec.run.start")}
              busy={starting || running}
              disabled={selected.size === 0}
              onPress={() => void start()}
            />
            <View style={{ flexDirection: "row", gap: 6, marginTop: 12 }}>
              <Ionicons name="information-circle-outline" size={14} color={c.secondary} />
              <Txt size={12} color={c.secondary} style={{ flex: 1 }}>
                {t("sec.run.note")}
              </Txt>
            </View>
          </Card>

          {current ? (
            <Card>
              <Txt size={18} weight="800">
                {current.title}
              </Txt>
              {current.status !== "running" ? (
                <View style={{ marginTop: 12, gap: 8 }}>
                  <View style={{ flexDirection: "row" }}>
                    <SelectField
                      value={dlTemplate}
                      onChange={setDlTemplate}
                      options={[
                        { value: "", label: t("sec.asRun") },
                        ...templates.map((x) => ({ value: x.id, label: x.name })),
                      ]}
                    />
                  </View>
                  <Button
                    small
                    icon="download-outline"
                    title={t("sec.download")}
                    onPress={() => void download(current.id, dlTemplate)}
                  />
                </View>
              ) : null}

              {running ? (
                <View
                  style={{
                    marginTop: 12,
                    flexDirection: "row",
                    gap: 12,
                    alignItems: "center",
                    padding: 16,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.panelHover,
                  }}
                >
                  <Ionicons name="hourglass-outline" size={20} color={c.accent} />
                  <Txt size={14} style={{ flex: 1 }}>
                    {t("sec.checking", { n: current.log.filter((l) => l.startsWith("[")).length })}
                  </Txt>
                </View>
              ) : null}

              {verdict ? (
                <View
                  style={{
                    marginTop: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    padding: 16,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: alpha(vColor, 0.4),
                    backgroundColor: alpha(vColor, 0.1),
                  }}
                >
                  <Ionicons name={vIcon} size={40} color={vColor} />
                  <View style={{ flex: 1 }}>
                    <Txt size={18} weight="800" color={vColor}>
                      {t(`sec.verdict.${verdict.level}` as "sec.verdict.good")}
                    </Txt>
                    <Txt size={12} color={c.secondary}>
                      {t(`sec.verdict.${verdict.level}.text` as "sec.verdict.good.text", {
                        fail: current.counts.fail,
                        warn: current.counts.warn,
                      })}
                    </Txt>
                  </View>
                  <Txt size={28} weight="900" color={vColor}>
                    {verdict.score}%
                  </Txt>
                </View>
              ) : null}

              {current.results.length > 0 ? (
                <>
                  <Label>{t("sec.filter")}</Label>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                    {(["all", "problems", "passed"] as Filter[]).map((fl) => (
                      <Chip
                        key={fl}
                        active={filter === fl}
                        onPress={() => setFilter(fl)}
                        label={`${t(`sec.filter.${fl}` as "sec.filter.all")} (${
                          fl === "all"
                            ? current.results.length
                            : fl === "passed"
                              ? current.counts.pass
                              : current.counts.fail + current.counts.warn + current.counts.info
                        })`}
                      />
                    ))}
                  </View>
                  <View style={{ gap: 12, marginTop: 12 }}>
                    {grouped.map(({ area, rows }) => (
                      <AreaGroup
                        key={`${area}-${filter}`}
                        title={areaLabel(area)}
                        rows={rows}
                        defaultOpen={rows.some((r) => r.status !== "PASS") || filter === "passed"}
                        chipColor={chipColor}
                      />
                    ))}
                  </View>
                </>
              ) : null}

              <LogBox
                title={t("sec.technical")}
                text={current.log.join("\n") || t("sec.starting")}
              />
            </Card>
          ) : null}
        </View>
      ) : null}

      {sub === "design" ? (
        <ReportDesigner
          style={style}
          setStyle={setStyle}
          templates={templates}
          templateId={templateId}
          onTemplateChange={setTemplateId}
          onReload={loadTemplates}
          onMessage={(kind, text) => setMsg({ kind, text })}
        />
      ) : null}

      {sub === "history" ? (
        <Card>
          <Txt size={18} weight="800" style={{ marginBottom: 8 }}>
            {t("sec.history.title")}
          </Txt>
          {runs.length === 0 ? (
            <Txt size={14} color={c.secondary}>
              {t("sec.history.empty")}
            </Txt>
          ) : (
            runs.map((r, i) => (
              <View
                key={r.id}
                style={{
                  paddingVertical: 12,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: c.border,
                  gap: 6,
                }}
              >
                <Txt size={14} weight="700">
                  {r.title}
                </Txt>
                <Txt size={12} color={c.secondary}>
                  {new Date(r.startedAt).toLocaleString()} · {statusLabel(r.status)} ·{" "}
                  {t("sec.history.counts", { fail: r.counts.fail, warn: r.counts.warn })}
                </Txt>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button
                    small
                    variant="secondary"
                    title={t("sec.history.open")}
                    onPress={() => {
                      setSub("run");
                      void open(r.id);
                    }}
                  />
                  {r.status === "done" ? (
                    <Button
                      small
                      variant="secondary"
                      icon="download-outline"
                      title={t("sec.download")}
                      onPress={() => void download(r.id)}
                    />
                  ) : null}
                </View>
              </View>
            ))
          )}
        </Card>
      ) : null}
    </View>
  );
}

function AreaGroup({
  title,
  rows,
  defaultOpen,
  chipColor,
}: {
  title: string;
  rows: ScanResult[];
  defaultOpen: boolean;
  chipColor: Record<ScanStatus, string>;
}) {
  const { palette: c, t } = usePrefs();
  const [open, setOpen] = useState(defaultOpen);
  const fails = rows.filter((r) => r.status === "FAIL").length;
  const warns = rows.filter((r) => r.status === "WARN").length;
  return (
    <View
      style={{
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.panelHover,
        overflow: "hidden",
      }}
    >
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12, minHeight: 48 }}
      >
        <Txt size={14} weight="800" style={{ flex: 1 }}>
          {title}
        </Txt>
        {fails > 0 ? <Pill label={String(fails)} color={chipColor.FAIL} /> : null}
        {warns > 0 ? <Pill label={String(warns)} color={chipColor.WARN} /> : null}
        <Txt size={12} weight="700" color={c.secondary}>
          {rows.length}
        </Txt>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={c.muted} />
      </Pressable>
      {open
        ? rows.map((r, i) => (
            <View
              key={i}
              style={{ padding: 12, borderTopWidth: 1, borderTopColor: c.border, gap: 6 }}
            >
              <Pill label={r.status} color={chipColor[r.status]} size={11} />
              <Txt size={14} weight="700">
                {r.name}
              </Txt>
              {r.detail ? (
                <Txt size={12} color={c.secondary}>
                  {r.detail}
                </Txt>
              ) : null}
              {r.why || r.fix ? (
                <View
                  style={{
                    gap: 4,
                    padding: 12,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.panel,
                  }}
                >
                  {r.why ? (
                    <Txt size={12} color={c.secondary}>
                      <Txt size={12} weight="700">
                        {t("sec.whatItMeans")}:{" "}
                      </Txt>
                      {r.why}
                    </Txt>
                  ) : null}
                  {r.fix ? (
                    <Txt size={12} color={c.secondary}>
                      <Txt size={12} weight="700">
                        {t("sec.howToFix")}:{" "}
                      </Txt>
                      {r.fix}
                    </Txt>
                  ) : null}
                </View>
              ) : null}
            </View>
          ))
        : null}
    </View>
  );
}
