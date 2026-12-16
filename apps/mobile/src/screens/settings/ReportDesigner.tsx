import { useRef, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePrefs } from "../../prefs";
import { alpha } from "../../theme";
import { ApiError } from "../../api/client";
import { Button, Card, Modal, Txt } from "../../components/ui";
import { SelectField } from "../../components/TaskUI";
import {
  BLOCK_GROUPS,
  DEFAULT_STYLE,
  SettingsApi,
  downloadFile,
  makeBlock,
  newId,
  type Align,
  type Block,
  type BlockType,
  type ReportStyle,
  type Template,
} from "../../api/settings";
import { CheckRow, ColorInput, Label, NumField, Segmented, TextField } from "./shared";

const FONTS = ["Calibri", "Arial", "Times New Roman", "Georgia", "Cambria", "Verdana", "Tahoma"];
const hexOk = (v: string) => /^[0-9a-fA-F]{6}$/.test(v);

type K = Parameters<ReturnType<typeof usePrefs>["t"]>[0];
type Rec = Record<string, unknown>;

type Field =
  | { kind: "text" | "textarea"; key: string; label: string; max?: number }
  | { kind: "number"; key: string; label: string; min: number; max: number }
  | { kind: "bool" | "color" | "align" | "level"; key: string; label: string };
const f = (kind: Field["kind"], key: string, label: string, extra: Rec = {}) =>
  ({ kind, key, label: `dsg.f.${label}`, ...extra }) as Field;
const SP: Field[] = [
  f("number", "before", "before", { min: 0, max: 60 }),
  f("number", "after", "after", { min: 0, max: 60 }),
];
const FIELDS: Record<string, Field[]> = {
  logos: [
    f("bool", "app", "appLogo"),
    f("bool", "uni", "uniLogo"),
    f("number", "height", "logoHeight", { min: 0.4, max: 2 }),
    f("align", "align", "align"),
    ...SP,
  ],
  title: [
    f("bool", "showOrganization", "showOrg"),
    f("bool", "showTitle", "showTitle"),
    f("number", "size", "size", { min: 12, max: 44 }),
    f("align", "align", "align"),
    ...SP,
  ],
  info: [
    f("bool", "showDate", "showDate"),
    f("bool", "showPreparedBy", "showPrepared"),
    f("bool", "showTarget", "showTarget"),
    f("bool", "showFocus", "showFocus"),
    f("align", "align", "align"),
    ...SP,
  ],
  heading: [
    f("text", "text", "text", { max: 200 }),
    f("level", "level", "level"),
    f("align", "align", "align"),
    f("color", "color", "color"),
    ...SP,
  ],
  text: [
    f("textarea", "text", "text", { max: 4000 }),
    f("number", "size", "size", { min: 7, max: 24 }),
    f("bool", "bold", "bold"),
    f("bool", "italic", "italic"),
    f("align", "align", "align"),
    f("color", "color", "color"),
    ...SP,
  ],
  callout: [
    f("textarea", "text", "text", { max: 1000 }),
    f("color", "fill", "fill"),
    f("color", "color", "color"),
    f("align", "align", "align"),
    ...SP,
  ],
  table: [f("bool", "header", "tableHeader"), ...SP],
  signature: [...SP],
  divider: [
    f("color", "color", "color"),
    f("number", "thickness", "thickness", { min: 0.5, max: 6 }),
    ...SP,
  ],
  spacer: [f("number", "height", "height", { min: 2, max: 200 })],
  pagebreak: [],
};
const SECTION_FIELDS: Field[] = [
  f("bool", "showHeading", "showHeading"),
  f("text", "heading", "heading", { max: 200 }),
];

const ALIGNS: { value: Align; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "left", icon: "reorder-three-outline" },
  { value: "center", icon: "menu-outline" },
  { value: "right", icon: "reorder-three-outline" },
  { value: "justify", icon: "list-outline" },
];

function BlockEditor({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  const { palette: c, t } = usePrefs();
  const rec = block as unknown as Rec;
  const set = (key: string, value: unknown) => onChange({ ...block, [key]: value } as Block);
  const fields = FIELDS[block.type] ?? SECTION_FIELDS;
  return (
    <View
      style={{
        marginTop: 12,
        padding: 12,
        gap: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.panel,
      }}
    >
      {fields.map((fd) => {
        const v = rec[fd.key];
        const label = t(fd.label as K);
        switch (fd.kind) {
          case "text":
          case "textarea":
            return (
              <View key={fd.key}>
                <Label>{label}</Label>
                <TextField
                  value={String(v ?? "")}
                  maxLength={fd.max}
                  multiline={fd.kind === "textarea"}
                  onChangeText={(x) => set(fd.key, x)}
                />
                {fd.kind === "textarea" ? (
                  <Txt size={12} muted style={{ marginTop: 4 }}>
                    {t("dsg.f.tokens")}
                  </Txt>
                ) : null}
              </View>
            );
          case "number":
            return (
              <View key={fd.key} style={{ flexDirection: "row" }}>
                <NumField
                  label={label}
                  value={Number(v ?? 0)}
                  min={fd.min}
                  max={fd.max}
                  onChange={(x) => set(fd.key, x)}
                />
              </View>
            );
          case "bool":
            return (
              <CheckRow
                key={fd.key}
                title={label}
                checked={Boolean(v)}
                onChange={(x) => set(fd.key, x)}
              />
            );
          case "color": {
            const val = typeof v === "string" ? v : "";
            return (
              <View key={fd.key}>
                <Label>{label}</Label>
                <ColorInput
                  value={val}
                  withHash={false}
                  onChange={(x) => set(fd.key, x || undefined)}
                />
                <Button
                  small
                  variant="ghost"
                  title={t("dsg.f.useTheme")}
                  disabled={!val}
                  onPress={() => set(fd.key, undefined)}
                  style={{ alignSelf: "flex-start", marginTop: 4 }}
                />
              </View>
            );
          }
          case "align":
            return (
              <View key={fd.key}>
                <Label>{label}</Label>
                <Segmented<Align>
                  value={(v as Align) ?? "left"}
                  onChange={(x) => set(fd.key, x)}
                  options={ALIGNS.map((a) => ({
                    value: a.value,
                    label: a.value.charAt(0).toUpperCase() + a.value.slice(1),
                  }))}
                />
              </View>
            );
          case "level":
            return (
              <View key={fd.key}>
                <Label>{label}</Label>
                <Segmented<"1" | "2">
                  value={String(v) === "2" ? "2" : "1"}
                  onChange={(x) => set(fd.key, x)}
                  options={[
                    { value: "1", label: t("dsg.f.levelBig") },
                    { value: "2", label: t("dsg.f.levelSmall") },
                  ]}
                />
              </View>
            );
        }
      })}
      {block.type === "table" ? (
        <TableEditor rows={block.rows} onChange={(rows) => set("rows", rows)} />
      ) : null}
      {block.type === "signature" ? (
        <LinesEditor lines={block.labels} onChange={(l) => set("labels", l)} />
      ) : null}
    </View>
  );
}

function LinesEditor({ lines, onChange }: { lines: string[]; onChange: (l: string[]) => void }) {
  const { t } = usePrefs();
  return (
    <View style={{ gap: 8 }}>
      <Label>{t("dsg.f.signLabels")}</Label>
      {lines.map((l, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          <TextField
            style={{ flex: 1 }}
            value={l}
            maxLength={60}
            onChangeText={(x) => onChange(lines.map((y, j) => (j === i ? x : y)))}
          />
          <Button
            small
            variant="secondary"
            icon="close"
            title=""
            disabled={lines.length <= 1}
            onPress={() => onChange(lines.filter((_, j) => j !== i))}
          />
        </View>
      ))}
      <Button
        small
        variant="ghost"
        icon="add"
        title={t("dsg.f.addLine")}
        disabled={lines.length >= 4}
        onPress={() => onChange([...lines, ""])}
        style={{ alignSelf: "flex-start" }}
      />
    </View>
  );
}

function TableEditor({ rows, onChange }: { rows: string[][]; onChange: (r: string[][]) => void }) {
  const { t } = usePrefs();
  const cols = Math.max(...rows.map((r) => r.length));
  const setCell = (r: number, ci: number, v: string) =>
    onChange(
      rows.map((row, i) =>
        i === r ? Array.from({ length: cols }, (_, j) => (j === ci ? v : (row[j] ?? ""))) : row,
      ),
    );
  return (
    <View style={{ gap: 8 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          {Array.from({ length: cols }, (_, ci) => (
            <TextField
              key={ci}
              style={{ flex: 1, minWidth: 0 }}
              value={row[ci] ?? ""}
              maxLength={200}
              onChangeText={(x) => setCell(r, ci, x)}
              accessibilityLabel={`${r + 1}.${ci + 1}`}
            />
          ))}
          <Pressable
            disabled={rows.length <= 1}
            accessibilityLabel={t("dsg.remove")}
            onPress={() => onChange(rows.filter((_, i) => i !== r))}
            hitSlop={8}
            style={{ opacity: rows.length <= 1 ? 0.4 : 1, padding: 6 }}
          >
            <Ionicons name="close" size={16} color="#94A3B8" />
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        <Button
          small
          variant="ghost"
          icon="add"
          title={t("dsg.f.addRow")}
          disabled={rows.length >= 12}
          onPress={() => onChange([...rows, Array.from({ length: cols }, () => "")])}
        />
        <Button
          small
          variant="ghost"
          icon="add"
          title={t("dsg.f.addCol")}
          disabled={cols >= 5}
          onPress={() =>
            onChange(rows.map((r) => [...Array.from({ length: cols }, (_, j) => r[j] ?? ""), ""]))
          }
        />
        <Button
          small
          variant="ghost"
          icon="close"
          title={t("dsg.f.delCol")}
          disabled={cols <= 1}
          onPress={() => onChange(rows.map((r) => r.slice(0, cols - 1)))}
        />
      </View>
    </View>
  );
}

export function ReportDesigner({
  style,
  setStyle,
  templates,
  templateId,
  onTemplateChange,
  onReload,
  onMessage,
}: {
  style: ReportStyle;
  setStyle: (s: ReportStyle) => void;
  templates: Template[];
  templateId: string;
  onTemplateChange: (id: string) => void;
  onReload: () => Promise<void>;
  onMessage: (kind: "ok" | "danger", text: string) => void;
}) {
  const { palette: c, t } = usePrefs();
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const past = useRef<ReportStyle[]>([]);
  const future = useRef<ReportStyle[]>([]);
  const [, bump] = useState(0);

  const commit = (next: ReportStyle) => {
    past.current = [...past.current.slice(-49), style];
    future.current = [];
    setStyle(next);
    bump((n) => n + 1);
  };
  const undo = () => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(style);
    setStyle(p);
    bump((n) => n + 1);
  };
  const redo = () => {
    const n = future.current.pop();
    if (!n) return;
    past.current.push(style);
    setStyle(n);
    bump((x) => x + 1);
  };

  const blocks = style.blocks;
  const setBlocks = (b: Block[]) => commit({ ...style, blocks: b });
  const current = templates.find((x) => x.id === templateId);
  const setG = <KK extends keyof ReportStyle>(k: KK, v: ReportStyle[KK]) =>
    commit({ ...style, [k]: v });
  const colorsValid = hexOk(style.primary) && hexOk(style.accent);

  const insertAt = (idx: number, b: Block) => {
    const next = [...blocks];
    next.splice(Math.min(idx, blocks.length), 0, b);
    setBlocks(next);
    setSelected(b.id);
  };
  const add = (type: BlockType) => {
    const at = selected ? blocks.findIndex((b) => b.id === selected) + 1 : blocks.length;
    insertAt(at <= 0 ? blocks.length : at, makeBlock(type));
    setAdding(false);
  };
  const step = (id: string, d: -1 | 1) => {
    const i = blocks.findIndex((b) => b.id === id);
    const j = i + d;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    setBlocks(next);
  };
  const dup = (b: Block) => {
    const i = blocks.findIndex((x) => x.id === b.id);
    insertAt(i + 1, { ...(JSON.parse(JSON.stringify(b)) as Block), id: newId() });
  };
  const del = (id: string) => {
    setBlocks(blocks.filter((b) => b.id !== id));
    if (selected === id) setSelected(null);
  };
  const edit = (b: Block) => setBlocks(blocks.map((x) => (x.id === b.id ? b : x)));

  async function save(update: boolean) {
    setBusy(true);
    try {
      const r =
        update && current
          ? await SettingsApi.updateTemplate(current.id, current.name, style)
          : await SettingsApi.createTemplate(name.trim(), style);
      await onReload();
      onTemplateChange(r.id);
      setName("");
      onMessage("ok", t("sec.tpl.saved"));
    } catch (e) {
      onMessage("danger", e instanceof ApiError ? e.message : t("sec.err.save"));
    } finally {
      setBusy(false);
    }
  }
  async function doRemove() {
    if (!current) return;
    setBusy(true);
    try {
      await SettingsApi.deleteTemplate(current.id);
      await onReload();
      onTemplateChange("");
      commit(DEFAULT_STYLE);
      onMessage("ok", t("sec.tpl.deleted"));
    } catch (e) {
      onMessage("danger", e instanceof ApiError ? e.message : t("sec.err.save"));
    } finally {
      setBusy(false);
    }
  }
  const remove = () =>
    Alert.alert(t("sec.tpl.delete"), t("sec.tpl.confirmDelete"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("sec.tpl.delete"), style: "destructive", onPress: () => void doRemove() },
    ]);
  async function sample() {
    const ok = await downloadFile(
      "/admin/security/templates/preview",
      "report-style-preview.docx",
      {
        method: "POST",
        body: { style },
      },
    );
    if (!ok) onMessage("danger", t("sec.err.report"));
  }

  return (
    <Card>
      <Txt size={18} weight="800">
        {t("dsg.title")}
      </Txt>
      <Txt size={14} muted style={{ marginTop: 4, marginBottom: 16 }}>
        {t("dsg.intro")}
      </Txt>

      <Label>{t("sec.tpl.pick")}</Label>
      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        <SelectField
          value={templateId}
          onChange={(id) => {
            onTemplateChange(id);
            const tpl = templates.find((x) => x.id === id);
            commit(tpl ? tpl.style : DEFAULT_STYLE);
          }}
          options={[
            { value: "", label: t("sec.template.default") },
            ...templates.map((x) => ({ value: x.id, label: x.name })),
          ]}
        />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
        <Button
          small
          variant="secondary"
          icon="arrow-undo"
          title={t("dsg.undo")}
          disabled={past.current.length === 0}
          onPress={undo}
        />
        <Button
          small
          variant="secondary"
          icon="arrow-redo"
          title={t("dsg.redo")}
          disabled={future.current.length === 0}
          onPress={redo}
        />
        <Button
          small
          variant="secondary"
          icon="refresh"
          title={t("sec.tpl.reset")}
          onPress={() => {
            onTemplateChange("");
            commit(DEFAULT_STYLE);
          }}
        />
        <Button
          small
          variant="secondary"
          icon="download-outline"
          title={t("sec.tpl.sample")}
          onPress={() => void sample()}
        />
      </View>

      <Txt size={14} weight="800" style={{ marginBottom: 12 }}>
        {t("dsg.page")}
      </Txt>
      <Label>{t("sec.style.primary")}</Label>
      <View style={{ marginBottom: 12 }}>
        <ColorInput value={style.primary} withHash={false} onChange={(v) => setG("primary", v)} />
      </View>
      <Label>{t("sec.style.accent")}</Label>
      <View style={{ marginBottom: 12 }}>
        <ColorInput value={style.accent} withHash={false} onChange={(v) => setG("accent", v)} />
      </View>
      <Label>{t("sec.style.font")}</Label>
      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        <SelectField
          value={style.font}
          onChange={(v) => setG("font", v)}
          options={FONTS.map((x) => ({ value: x, label: x }))}
        />
      </View>
      <View style={{ flexDirection: "row", gap: 12, marginBottom: 12 }}>
        <NumField
          label={t("sec.style.size")}
          value={style.baseSize}
          min={9}
          max={13}
          onChange={(v) => setG("baseSize", v)}
        />
        <NumField
          label={`${t("dsg.margin")} (")`}
          value={style.margin}
          min={0.5}
          max={1.5}
          onChange={(v) => setG("margin", v)}
        />
      </View>
      <Label>{t("sec.style.page")}</Label>
      <View style={{ marginBottom: 12 }}>
        <Segmented<ReportStyle["pageSize"]>
          value={style.pageSize}
          onChange={(v) => setG("pageSize", v)}
          options={[
            { value: "A4", label: "A4" },
            { value: "Letter", label: "Letter" },
          ]}
        />
      </View>
      <Label>{t("sec.style.lang")}</Label>
      <View style={{ marginBottom: 12 }}>
        <Segmented<ReportStyle["lang"]>
          value={style.lang}
          onChange={(v) => setG("lang", v)}
          options={[
            { value: "en", label: "English" },
            { value: "so", label: "Soomaali" },
            { value: "ar", label: "العربية" },
          ]}
        />
      </View>
      <CheckRow
        title={t("sec.style.striped")}
        checked={style.stripedTables}
        onChange={(v) => setG("stripedTables", v)}
      />
      <CheckRow
        title={t("dsg.pageNumbers")}
        checked={style.showPageNumbers}
        onChange={(v) => setG("showPageNumbers", v)}
      />
      <Label>{t("sec.style.header")}</Label>
      <TextField
        value={style.headerText}
        maxLength={120}
        onChangeText={(v) => setG("headerText", v)}
        style={{ marginBottom: 12 }}
      />
      <Label>{t("sec.style.footer")}</Label>
      <TextField
        value={style.footerText}
        maxLength={160}
        onChangeText={(v) => setG("footerText", v)}
        style={{ marginBottom: 20 }}
      />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <Txt size={14} weight="800">
          {t("dsg.palette")}
        </Txt>
        <Button small icon="add" title="" onPress={() => setAdding(true)} />
      </View>
      {blocks.length === 0 ? (
        <Txt size={14} muted align="center" style={{ paddingVertical: 24 }}>
          {t("dsg.empty")}
        </Txt>
      ) : null}
      <View style={{ gap: 8 }}>
        {blocks.map((b, i) => {
          const sel = selected === b.id;
          return (
            <View
              key={b.id}
              style={{
                padding: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: sel ? c.accent : c.border,
                backgroundColor: sel ? alpha(c.accent, 0.06) : c.panelHover,
              }}
            >
              <Pressable
                onPress={() => setSelected(sel ? null : b.id)}
                accessibilityRole="button"
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <View style={{ flex: 1 }}>
                  <Txt size={14} weight="700">
                    {t(`blk.${b.type}` as K)}
                  </Txt>
                  <Txt size={12} muted>
                    {t(`blk.${b.type}.hint` as K)}
                  </Txt>
                </View>
                <Ionicons name={sel ? "chevron-up" : "chevron-down"} size={16} color={c.muted} />
              </Pressable>
              {sel ? (
                <>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                    <Button
                      small
                      variant="secondary"
                      icon="arrow-up"
                      title=""
                      disabled={i === 0}
                      onPress={() => step(b.id, -1)}
                    />
                    <Button
                      small
                      variant="secondary"
                      icon="arrow-down"
                      title=""
                      disabled={i === blocks.length - 1}
                      onPress={() => step(b.id, 1)}
                    />
                    <Button
                      small
                      variant="secondary"
                      icon="copy-outline"
                      title=""
                      onPress={() => dup(b)}
                    />
                    <Button
                      small
                      variant="danger"
                      icon="trash-outline"
                      title=""
                      onPress={() => del(b.id)}
                    />
                  </View>
                  <BlockEditor block={b} onChange={edit} />
                </>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={{ marginTop: 20 }}>
        <Label>{t("sec.tpl.name")}</Label>
        <TextField value={name} onChangeText={setName} maxLength={80} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          <Button
            small
            icon="save-outline"
            title={t("sec.tpl.save")}
            busy={busy}
            disabled={!name.trim() || !colorsValid}
            onPress={() => void save(false)}
          />
          {current ? (
            <>
              <Button
                small
                variant="secondary"
                icon="save-outline"
                title={t("sec.tpl.update")}
                busy={busy}
                disabled={!colorsValid}
                onPress={() => void save(true)}
              />
              <Button
                small
                variant="danger"
                icon="trash-outline"
                title={t("sec.tpl.delete")}
                disabled={busy}
                onPress={remove}
              />
            </>
          ) : null}
        </View>
        <Txt size={12} color={c.secondary} style={{ marginTop: 8 }}>
          {t("sec.tpl.useOnRun")}
        </Txt>
      </View>

      <Modal
        visible={adding}
        onClose={() => setAdding(false)}
        title={t("dsg.palette")}
        description={t("dsg.paletteHelp")}
      >
        {BLOCK_GROUPS.map((g) => (
          <View key={g.group} style={{ marginBottom: 12 }}>
            <Label>{t(`dsg.group.${g.group}` as K)}</Label>
            {g.types.map((ty) => (
              <Pressable
                key={ty}
                onPress={() => add(ty)}
                accessibilityRole="button"
                style={{
                  minHeight: 48,
                  justifyContent: "center",
                  paddingHorizontal: 12,
                  marginBottom: 6,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.app,
                }}
              >
                <Txt size={14} weight="700">
                  {t(`blk.${ty}` as K)}
                </Txt>
                <Txt size={12} muted>
                  {t(`blk.${ty}.hint` as K)}
                </Txt>
              </Pressable>
            ))}
          </View>
        ))}
      </Modal>
    </Card>
  );
}
