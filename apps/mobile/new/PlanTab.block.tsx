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
      .then((b) => { setPrices(b.prices ?? {}); setPaidUntil(b.paidUntil); })
      .catch(() => undefined); // prices are a nicety; the tab works without them
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <Banner tone="danger">{err}</Banner>;
  if (!o) return <Txt color={c.secondary}>{tp("loading")}</Txt>;

  const isAdmin = user?.role === "ADMINISTRATOR";
  const lim = (n: number | null, mb = false) => (n === null ? tp("unlimited") : mb ? fmtMb(n) : n.toLocaleString());
  const rows: { key: string; label: string; used: number; max: number | null; mb?: boolean }[] = [
    { key: "users", label: tp("users"), used: o.usage.users, max: o.limits.users },
    { key: "offices", label: tp("offices"), used: o.usage.offices, max: o.limits.offices },
    { key: "storage", label: tp("storage"), used: o.usage.storageMb, max: o.limits.storageMb, mb: true },
  ];
  if (o.limits.subOrgs) rows.push({ key: "subOrgs", label: tp("subOrgs"), used: o.usage.subOrgs, max: o.limits.subOrgs });
  const worst = rows
    .filter((r) => r.max)
    .map((r) => ({ ...r, pct: Math.round((r.used / (r.max as number)) * 100) }))
    .sort((a, b) => b.pct - a.pct)[0];

  const plans = [...o.plans].sort((a, b) => PLAN_ORDER.indexOf(a.key) - PLAN_ORDER.indexOf(b.key));
  const money = (key: string) => (key === "FREE" ? tp("free") : prices[key] ? `${usd(prices[key])}` : "");
  const date = paidUntil ? new Date(paidUntil).toLocaleDateString(language === "so" ? "en-GB" : language) : null;
  const rtl = isRtl ? ({ writingDirection: "rtl" as const, textAlign: "right" as const }) : undefined;

  return (
    <View>
      <SectionHeader title={tp("title")} desc={o.organization.name} />

      <Card style={{ marginBottom: 14 }}>
        <Txt size={12} color={c.secondary} style={rtl}>{tp("yourPlan")}</Txt>
        <View style={{ flexDirection: isRtl ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
          <Txt size={22} weight="800">{o.limits.label}</Txt>
          <Pill label={o.organization.status === "ACTIVE" ? tp("active") : tp("suspended")} color={o.organization.status === "ACTIVE" ? c.emerald : c.redSoft} />
        </View>
        <Txt size={12} color={c.secondary} style={[{ marginTop: 6 }, rtl]}>{date ? tp("paidUntil", { date }) : tp("notBilled")}</Txt>
      </Card>

      {worst && worst.pct >= 100 ? (
        <Banner tone="danger">{worst.key === "storage" ? tp("storageFull") : tp("atLimit", { what: worst.label })}</Banner>
      ) : worst && worst.pct >= 80 ? (
        <Banner tone="warn">{tp("nearLimit", { what: worst.label, pct: worst.pct })}</Banner>
      ) : null}

      <Txt weight="800" style={[{ marginTop: 12, marginBottom: 10 }, rtl]}>{tp("usage")}</Txt>
      {rows.map((r) => (
        <Meter key={r.key} label={r.label} used={r.used} max={r.max} unit={r.mb ? " MB" : ""} />
      ))}

      <Txt weight="800" style={[{ marginTop: 18, marginBottom: 10 }, rtl]}>{tp("compare")}</Txt>
      {plans.map((p) => {
        const current = p.key === o.organization.plan;
        return (
          <Card key={p.key} style={{ marginBottom: 10, borderWidth: current ? 2 : 1, borderColor: current ? c.accent : c.border }}>
            <View style={{ flexDirection: isRtl ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "center" }}>
              <Txt size={16} weight="800">{p.label}</Txt>
              {current ? <Pill label={tp("current")} color={c.accent} /> : null}
            </View>
            <View style={{ flexDirection: isRtl ? "row-reverse" : "row", alignItems: "flex-end", marginTop: 6 }}>
              <Txt size={24} weight="800" color={c.accent}>{money(p.key) || "—"}</Txt>
              {p.key !== "FREE" && prices[p.key] ? <Txt size={12} color={c.secondary} style={{ marginHorizontal: 4, marginBottom: 4 }}>{tp("perMonth")}</Txt> : null}
            </View>
            <Txt size={12} color={c.secondary} style={[{ marginTop: 2, marginBottom: 8 }, rtl]}>{tp(`tag_${p.key}` as never)}</Txt>
            <Txt size={13} style={rtl}>• {tp("usersN", { n: lim(p.users) })}</Txt>
            <Txt size={13} style={rtl}>• {tp("officesN", { n: lim(p.offices) })}</Txt>
            <Txt size={13} style={rtl}>• {tp("storageN", { n: lim(p.storageMb, true) })}</Txt>
            {p.subOrgs ? <Txt size={13} style={rtl}>• {tp("subOrgsN", { n: lim(p.subOrgs) })}</Txt> : null}
          </Card>
        );
      })}

      <Banner tone="info">{isAdmin ? tp("upgradeHint") : tp("upgradeAdmin")}</Banner>
      <Txt size={12} color={c.secondary} style={[{ marginTop: 8 }, rtl]}>{tp("needMore")}</Txt>

      {o.canHaveSubOrgs ? (
        <View style={{ marginTop: 16 }}>
          <Txt weight="800" style={[{ marginBottom: 8 }, rtl]}>{tp("subOrgsTitle")} ({kids.length})</Txt>
          {kids.map((k) => (
            <Txt key={k.id} size={13} color={c.secondary} style={[{ marginBottom: 4 }, rtl]}>
              {k.name} · {k.slug} · {k.plan} · {k.users} · {k.status === "ACTIVE" ? tp("active") : tp("suspended")}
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

