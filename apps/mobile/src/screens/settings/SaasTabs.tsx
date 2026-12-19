import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { usePrefs } from "../../prefs";
import { useAuth } from "../../auth/AuthContext";
import { request, ApiError } from "../../api/client";
import { Banner, Button, Card, Chip, Field, Pill, Txt } from "../../components/ui";
import { termFor, setRoleOverrides, type Edition } from "../../i18n/edition";
import { usePlanText } from "../../i18n/plans";
import { SectionHeader } from "./shared";

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const errText = (e: unknown, fb: string) => (e instanceof ApiError ? e.message : fb);

/* ───────────── Plan & usage (live, from /org) ───────────── */
type PlanRow = {
  key: string;
  label: string;
  users: number | null;
  offices: number | null;
  storageMb: number | null;
  subOrgs: number | null;
};
type OrgSummary = {
  organization: { name: string; plan: string; status: string; trialEndsAt: string | null };
  limits: PlanRow;
  usage: { users: number; offices: number; subOrgs: number; storageMb: number };
  canHaveSubOrgs: boolean;
  plans: PlanRow[];
};
type Kid = { id: string; name: string; slug: string; plan: string; status: string; users: number };

function Meter({
  label,
  used,
  max,
  unit = "",
}: {
  label: string;
  used: number;
  max: number | null;
  unit?: string;
}) {
  const { palette: c } = usePrefs();
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const bar = pct >= 100 ? c.redSoft : pct >= 80 ? c.amber : c.emerald;
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
        <Txt size={14} weight="700">
          {label}
        </Txt>
        <Txt size={14} color={c.secondary}>
          {used.toLocaleString()}
          {unit} / {max === null ? "Unlimited" : `${max.toLocaleString()}${unit}`}
        </Txt>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border, overflow: "hidden" }}>
        <View
          style={{ height: 8, borderRadius: 4, backgroundColor: bar, width: `${max ? pct : 4}%` }}
        />
      </View>
    </View>
  );
}

const fmtMb = (mb: number) => (mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${mb} MB`);
const PLAN_ORDER = ["FREE", "STARTER", "BUSINESS", "ENTERPRISE"];

export function PlanTab() {
  const { palette: c, language, isRtl } = usePrefs();
  const { user } = useAuth();
  const tp = usePlanText();
  const [o, setO] = useState<OrgSummary | null>(null);
  const [kids, setKids] = useState<Kid[]>([]);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [paidUntil, setPaidUntil] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    request<OrgSummary>("/org")
      .then(async (r) => {
        setO(r);
        if (r.canHaveSubOrgs) {
          const k = await request<{ organizations: Kid[] }>("/org/children").catch(() => null);
          if (k) setKids(k.organizations);
        }
      })
      .catch((e) => setErr(errText(e, tp("loadError"))));
    request<Billing>("/org/billing")
      .then((b) => {
        setPrices(b.prices ?? {});
        setPaidUntil(b.paidUntil);
      })
      .catch(() => undefined); // prices are a nicety; the tab works without them
  }, []);

  if (err) return <Banner tone="danger">{err}</Banner>;
  if (!o) return <Txt color={c.secondary}>{tp("loading")}</Txt>;

  const isAdmin = user?.role === "ADMINISTRATOR";
  const lim = (n: number | null, mb = false) =>
    n === null ? tp("unlimited") : mb ? fmtMb(n) : n.toLocaleString();
  const rows: { key: string; label: string; used: number; max: number | null; mb?: boolean }[] = [
    { key: "users", label: tp("users"), used: o.usage.users, max: o.limits.users },
    { key: "offices", label: tp("offices"), used: o.usage.offices, max: o.limits.offices },
    {
      key: "storage",
      label: tp("storage"),
      used: o.usage.storageMb,
      max: o.limits.storageMb,
      mb: true,
    },
  ];
  if (o.limits.subOrgs)
    rows.push({
      key: "subOrgs",
      label: tp("subOrgs"),
      used: o.usage.subOrgs,
      max: o.limits.subOrgs,
    });
  const worst = rows
    .filter((r) => r.max)
    .map((r) => ({ ...r, pct: Math.round((r.used / (r.max as number)) * 100) }))
    .sort((a, b) => b.pct - a.pct)[0];

  const plans = [...o.plans].sort((a, b) => PLAN_ORDER.indexOf(a.key) - PLAN_ORDER.indexOf(b.key));
  const money = (key: string) =>
    key === "FREE" ? tp("free") : prices[key] ? `${usd(prices[key])}` : "";
  const date = paidUntil
    ? new Date(paidUntil).toLocaleDateString(language === "so" ? "en-GB" : language)
    : null;
  const rtl = isRtl ? { writingDirection: "rtl" as const, textAlign: "right" as const } : undefined;

  return (
    <View>
      <SectionHeader title={tp("title")} desc={o.organization.name} />

      <Card style={{ marginBottom: 14 }}>
        <Txt size={12} color={c.secondary} style={rtl}>
          {tp("yourPlan")}
        </Txt>
        <View
          style={{
            flexDirection: isRtl ? "row-reverse" : "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 4,
          }}
        >
          <Txt size={22} weight="800">
            {o.limits.label}
          </Txt>
          <Pill
            label={o.organization.status === "ACTIVE" ? tp("active") : tp("suspended")}
            color={o.organization.status === "ACTIVE" ? c.emerald : c.redSoft}
          />
        </View>
        <Txt size={12} color={c.secondary} style={[{ marginTop: 6 }, rtl]}>
          {date ? tp("paidUntil", { date }) : tp("notBilled")}
        </Txt>
      </Card>

      {worst && worst.pct >= 100 ? (
        <Banner tone="danger">
          {worst.key === "storage" ? tp("storageFull") : tp("atLimit", { what: worst.label })}
        </Banner>
      ) : worst && worst.pct >= 80 ? (
        <Banner tone="warn">{tp("nearLimit", { what: worst.label, pct: worst.pct })}</Banner>
      ) : null}

      <Txt weight="800" style={[{ marginTop: 12, marginBottom: 10 }, rtl]}>
        {tp("usage")}
      </Txt>
      {rows.map((r) => (
        <Meter key={r.key} label={r.label} used={r.used} max={r.max} unit={r.mb ? " MB" : ""} />
      ))}

      <Txt weight="800" style={[{ marginTop: 18, marginBottom: 10 }, rtl]}>
        {tp("compare")}
      </Txt>
      {plans.map((p) => {
        const current = p.key === o.organization.plan;
        return (
          <Card
            key={p.key}
            style={{
              marginBottom: 10,
              borderWidth: current ? 2 : 1,
              borderColor: current ? c.accent : c.border,
            }}
          >
            <View
              style={{
                flexDirection: isRtl ? "row-reverse" : "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Txt size={16} weight="800">
                {p.label}
              </Txt>
              {current ? <Pill label={tp("current")} color={c.accent} /> : null}
            </View>
            <View
              style={{
                flexDirection: isRtl ? "row-reverse" : "row",
                alignItems: "flex-end",
                marginTop: 6,
              }}
            >
              <Txt size={24} weight="800" color={c.accent}>
                {money(p.key) || "—"}
              </Txt>
              {p.key !== "FREE" && prices[p.key] ? (
                <Txt size={12} color={c.secondary} style={{ marginHorizontal: 4, marginBottom: 4 }}>
                  {tp("perMonth")}
                </Txt>
              ) : null}
            </View>
            <Txt size={12} color={c.secondary} style={[{ marginTop: 2, marginBottom: 8 }, rtl]}>
              {tp(`tag_${p.key}` as never)}
            </Txt>
            <Txt size={13} style={rtl}>
              • {tp("usersN", { n: lim(p.users) })}
            </Txt>
            <Txt size={13} style={rtl}>
              • {tp("officesN", { n: lim(p.offices) })}
            </Txt>
            <Txt size={13} style={rtl}>
              • {tp("storageN", { n: lim(p.storageMb, true) })}
            </Txt>
            {p.subOrgs ? (
              <Txt size={13} style={rtl}>
                • {tp("subOrgsN", { n: lim(p.subOrgs) })}
              </Txt>
            ) : null}
          </Card>
        );
      })}

      <Banner tone="info">{isAdmin ? tp("upgradeHint") : tp("upgradeAdmin")}</Banner>
      <Txt size={12} color={c.secondary} style={[{ marginTop: 8 }, rtl]}>
        {tp("needMore")}
      </Txt>

      {o.canHaveSubOrgs ? (
        <View style={{ marginTop: 16 }}>
          <Txt weight="800" style={[{ marginBottom: 8 }, rtl]}>
            {tp("subOrgsTitle")} ({kids.length})
          </Txt>
          {kids.map((k) => (
            <Txt key={k.id} size={13} color={c.secondary} style={[{ marginBottom: 4 }, rtl]}>
              {k.name} · {k.slug} · {k.plan} · {k.users} ·{" "}
              {k.status === "ACTIVE" ? tp("active") : tp("suspended")}
            </Txt>
          ))}
        </View>
      ) : null}

      {isAdmin ? (
        <View style={{ marginTop: 24 }}>
          <BillingTab />
        </View>
      ) : null}
    </View>
  );
}

/* ───────────── Billing ───────────── */
type Plan = "STARTER" | "BUSINESS" | "ENTERPRISE";
type Billing = {
  plan: string;
  paidUntil: string | null;
  status: string;
  prices: Record<string, number>;
  methods: { card: boolean; mobileMoney: boolean };
  payments: {
    id: string;
    provider: string;
    plan: string;
    months: number;
    amountCents: number;
    status: string;
    createdAt: string;
  }[];
};

export function BillingTab() {
  const { palette: c } = usePrefs();
  const [b, setB] = useState<Billing | null>(null);
  const [plan, setPlan] = useState<Plan>("STARTER");
  const [months, setMonths] = useState(1);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    request<Billing>("/org/billing")
      .then(setB)
      .catch((e) => setMsg({ ok: false, text: errText(e, "Could not load billing.") }));
  }, []);
  useEffect(load, [load]);

  const pay = async (method: "card" | "waafi") => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await request<{ redirectUrl?: string }>("/org/billing/checkout", {
        method: "POST",
        body: { plan, months, method, phone: method === "waafi" ? phone.trim() : undefined },
      });
      if (r.redirectUrl) {
        await WebBrowser.openBrowserAsync(r.redirectUrl);
        setMsg({
          ok: true,
          text: "If you completed the payment, your plan updates in a few seconds.",
        });
        setTimeout(load, 4000);
      } else {
        setMsg({ ok: true, text: "Payment approved. Subscription extended." });
        load();
      }
    } catch (e) {
      setMsg({ ok: false, text: errText(e, "Payment failed.") });
    } finally {
      setBusy(false);
    }
  };

  if (!b)
    return msg ? (
      <Banner tone="danger">{msg.text}</Banner>
    ) : (
      <Txt color={c.secondary}>Loading…</Txt>
    );
  const total = (b.prices[plan] ?? 0) * months;
  return (
    <View>
      <SectionHeader title="Subscription & payment" desc="Renew or change your plan." />
      <Txt style={{ marginBottom: 12 }}>
        Current plan <Txt weight="800">{b.plan}</Txt>
        {b.paidUntil
          ? ` · paid until ${new Date(b.paidUntil).toLocaleDateString()}`
          : " · no billing period set"}
      </Txt>
      {b.methods.card || b.methods.mobileMoney ? (
        <View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {(["STARTER", "BUSINESS", "ENTERPRISE"] as Plan[]).map((p) => (
              <Chip
                key={p}
                label={`${p} ${usd(b.prices[p] ?? 0)}/mo`}
                active={plan === p}
                onPress={() => setPlan(p)}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
            {[1, 3, 6, 12].map((m) => (
              <Chip key={m} label={`${m} mo`} active={months === m} onPress={() => setMonths(m)} />
            ))}
          </View>
          <Txt weight="800" style={{ marginBottom: 12 }}>
            Total {usd(total)}
          </Txt>
          {b.methods.card ? (
            <Button
              icon="card-outline"
              title="Pay by card"
              busy={busy}
              onPress={() => void pay("card")}
            />
          ) : null}
          {b.methods.mobileMoney ? (
            <View style={{ marginTop: 12 }}>
              <Field
                label="ZAAD / EVC number"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                placeholder="e.g. 063xxxxxxx"
              />
              <Button
                variant="secondary"
                icon="phone-portrait-outline"
                title="Pay with ZAAD"
                busy={busy}
                disabled={!phone.trim()}
                onPress={() => void pay("waafi")}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <Banner tone="info">
          Online payment is not enabled yet. Contact eALIF to renew or change your plan.
        </Banner>
      )}
      {msg ? <Banner tone={msg.ok ? "ok" : "danger"}>{msg.text}</Banner> : null}
      {b.payments.map((p) => (
        <Txt key={p.id} size={12} color={c.secondary} style={{ marginTop: 6 }}>
          {new Date(p.createdAt).toLocaleDateString()} · {p.provider} · {p.plan} × {p.months} ·{" "}
          {usd(p.amountCents)} · {p.status}
        </Txt>
      ))}
    </View>
  );
}

/* ───────────── Role names ───────────── */
const ROLES: { key: string; base: string }[] = [
  { key: "DEAN", base: "Dean" },
  { key: "DEPUTY", base: "Deputy Dean" },
  { key: "FACULTY_COORDINATOR", base: "Faculty Coordinator" },
  { key: "LABS_COORDINATOR", base: "Labs Coordinator" },
  { key: "LAB_TECHNICIAN", base: "Lab Technician" },
  { key: "ADMINISTRATOR", base: "Administrator" },
];

export function RoleNamesTab() {
  const { palette: c, edition, setRoleLabels } = usePrefs();
  const { user } = useAuth();
  const [vals, setVals] = useState<Record<string, string>>(user?.organization?.roleLabels ?? {});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (next: Record<string, string> | null) => {
    setBusy(true);
    setMsg(null);
    try {
      await request("/org", { method: "PATCH", body: { roleLabels: next } });
      setRoleOverrides(next);
      setRoleLabels(next);
      if (!next) setVals({});
      setMsg({ ok: true, text: next ? "Role names saved." : "Reset to defaults." });
    } catch (e) {
      setMsg({ ok: false, text: errText(e, "Could not save.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <SectionHeader
        title="Role names"
        desc="Rename roles to match your organisation. Changes what people see, not what they can do."
      />
      {ROLES.map((r) => (
        <Field
          key={r.key}
          label={r.key.replace(/_/g, " ")}
          value={vals[r.key] ?? ""}
          maxLength={40}
          placeholder={termFor(edition as Edition, r.base)}
          onChangeText={(v) => setVals({ ...vals, [r.key]: v })}
        />
      ))}
      <Button icon="save-outline" title="Save names" busy={busy} onPress={() => void save(vals)} />
      <View style={{ height: 8 }} />
      <Button
        variant="ghost"
        title="Reset to defaults"
        disabled={busy}
        onPress={() => void save(null)}
      />
      {msg ? (
        <Banner tone={msg.ok ? "ok" : "danger"}>{msg.text}</Banner>
      ) : (
        <View style={{ height: 1, backgroundColor: c.border }} />
      )}
    </View>
  );
}

/* ───────────── Provider (eALIF only) ───────────── */
type Req = {
  id: string;
  organizationName: string;
  contactName: string;
  email: string;
  edition?: string;
};
type VOrg = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: "ACTIVE" | "SUSPENDED";
  paidUntil: string | null;
  users: number;
};

export function ProviderTab() {
  const { palette: c } = usePrefs();
  const [reqs, setReqs] = useState<Req[]>([]);
  const [orgs, setOrgs] = useState<VOrg[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, o] = await Promise.all([
        request<{ requests: Req[] }>("/provider/access-requests?status=PENDING_REVIEW"),
        request<{ organizations: VOrg[] }>("/provider/orgs"),
      ]);
      setReqs(r.requests);
      setOrgs(o.organizations);
    } catch (e) {
      setMsg({ ok: false, text: errText(e, "Could not load.") });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e, "Failed.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <SectionHeader title="Customers" desc="Access requests and organisations (eALIF only)." />
      {msg ? <Banner tone={msg.ok ? "ok" : "danger"}>{msg.text}</Banner> : null}
      <Txt weight="800" style={{ marginVertical: 8 }}>
        Pending requests ({reqs.length})
      </Txt>
      {reqs.map((r) => (
        <Card key={r.id} style={{ marginBottom: 10 }}>
          <Txt weight="800">{r.organizationName}</Txt>
          <Txt size={12} color={c.secondary}>
            {r.contactName} · {r.email}
          </Txt>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <View style={{ flex: 1 }}>
              <Button
                small
                title="Approve"
                disabled={busy}
                onPress={() =>
                  void run(
                    () =>
                      request(`/provider/access-requests/${r.id}/approve`, {
                        method: "POST",
                        body: { plan: "STARTER", months: 1 },
                      }),
                    `${r.organizationName} approved. Welcome email sent.`,
                  )
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                small
                variant="danger"
                title="Reject"
                disabled={busy}
                onPress={() =>
                  void run(
                    () =>
                      request(`/provider/access-requests/${r.id}/reject`, {
                        method: "POST",
                        body: {},
                      }),
                    "Request rejected.",
                  )
                }
              />
            </View>
          </View>
        </Card>
      ))}
      <Txt weight="800" style={{ marginVertical: 8 }}>
        Organisations ({orgs.length})
      </Txt>
      {orgs.map((o) => (
        <Card key={o.id} style={{ marginBottom: 10 }}>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
          >
            <Txt weight="800" style={{ flex: 1 }}>
              {o.name}
            </Txt>
            <Pill label={o.status} color={o.status === "ACTIVE" ? c.emerald : c.redSoft} />
          </View>
          <Txt size={12} color={c.secondary}>
            {o.slug} · {o.plan} · {o.users} users
            {o.paidUntil ? ` · paid to ${new Date(o.paidUntil).toLocaleDateString()}` : ""}
          </Txt>
          <View style={{ marginTop: 10 }}>
            <Button
              small
              variant={o.status === "ACTIVE" ? "danger" : "secondary"}
              title={o.status === "ACTIVE" ? "Suspend" : "Reactivate"}
              disabled={busy}
              onPress={() =>
                void run(
                  () =>
                    request(`/provider/orgs/${o.id}`, {
                      method: "PATCH",
                      body: { status: o.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                    }),
                  "Updated.",
                )
              }
            />
          </View>
        </Card>
      ))}
    </View>
  );
}
