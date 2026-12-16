"use client";

import { useCallback, useEffect, useState } from "react";
import { CreditCard, Smartphone } from "lucide-react";
import { api, ApiError } from "@/lib/api";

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

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export default function BillingSection() {
  const [b, setB] = useState<Billing | null>(null);
  const [plan, setPlan] = useState<Plan>("STARTER");
  const [months, setMonths] = useState(1);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    api<Billing>("/org/billing")
      .then(setB)
      .catch(() => setB(null));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("paid");
    if (p === "1")
      setMsg({ ok: true, text: "Payment received. Your subscription updates in a few seconds." });
  }, []);

  async function pay(method: "card" | "waafi") {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ redirectUrl?: string; paid?: boolean }>("/org/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          plan,
          months,
          method,
          phone: method === "waafi" ? phone : undefined,
        }),
      });
      if (r.redirectUrl) {
        window.location.href = r.redirectUrl;
        return;
      }
      setMsg({ ok: true, text: "Payment approved. Subscription extended." });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "Payment failed." });
    } finally {
      setBusy(false);
    }
  }

  if (!b) return null;
  const total = (b.prices[plan] ?? 0) * months;
  const input = "rounded-lg border border-border bg-surface px-3 py-2 text-sm";

  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
        <CreditCard size={18} className="text-accent" /> Subscription &amp; payment
      </h2>
      <p className="text-sm text-secondary">
        Current plan <strong>{b.plan}</strong>
        {b.paidUntil ? (
          <>
            {" "}
            · paid until <strong>{new Date(b.paidUntil).toLocaleDateString()}</strong>
          </>
        ) : (
          " · no billing period set"
        )}
      </p>
      {b.methods.card || b.methods.mobileMoney ? (
        <div className="flex flex-wrap items-end gap-3">
          <select className={input} value={plan} onChange={(e) => setPlan(e.target.value as Plan)}>
            {(["STARTER", "BUSINESS", "ENTERPRISE"] as Plan[]).map((p) => (
              <option key={p} value={p}>
                {p} — {usd(b.prices[p] ?? 0)}/mo
              </option>
            ))}
          </select>
          <select
            className={input}
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
          >
            {[1, 3, 6, 12].map((m) => (
              <option key={m} value={m}>
                {m} month{m > 1 ? "s" : ""}
              </option>
            ))}
          </select>
          <span className="text-sm font-bold">Total {usd(total)}</span>
          {b.methods.card && (
            <button
              disabled={busy}
              onClick={() => pay("card")}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-black disabled:opacity-50"
            >
              Pay by card
            </button>
          )}
          {b.methods.mobileMoney && (
            <>
              <input
                className={input}
                placeholder="ZAAD / EVC number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <button
                disabled={busy || !phone}
                onClick={() => pay("waafi")}
                className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-bold disabled:opacity-50"
              >
                <Smartphone size={14} /> Pay with ZAAD
              </button>
            </>
          )}
        </div>
      ) : (
        <p className="text-sm text-secondary">
          Online payment is not enabled yet. Contact eALIF to renew or change your plan.
        </p>
      )}
      {msg && (
        <p className={`text-sm font-bold ${msg.ok ? "text-emerald-500" : "text-red-500"}`}>
          {msg.text}
        </p>
      )}
      {b.payments.length > 0 && (
        <table className="w-full text-left text-xs">
          <tbody>
            {b.payments.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <td className="py-1.5">{new Date(p.createdAt).toLocaleDateString()}</td>
                <td>{p.provider}</td>
                <td>
                  {p.plan} × {p.months}
                </td>
                <td>{usd(p.amountCents)}</td>
                <td>{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
