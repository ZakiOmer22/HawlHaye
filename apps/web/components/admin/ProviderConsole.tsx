"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

type Req = {
  id: string;
  organizationName: string;
  contactName: string;
  email: string;
  phone: string | null;
  edition: "EDUCATION" | "BUSINESS";
  expectedUsers: number | null;
  message: string | null;
  status: string;
  createdAt: string;
};

const input = "rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const btn =
  "rounded-lg border border-border px-3 py-1.5 text-xs font-bold hover:bg-surface disabled:opacity-50";
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

/** eALIF-only: create customer organisations and review access requests. */
export default function ProviderConsole({ onChanged }: { onChanged: () => void }) {
  const [reqs, setReqs] = useState<Req[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    name: "",
    adminName: "",
    adminEmail: "",
    adminPassword: "",
    plan: "STARTER",
    edition: "EDUCATION",
    months: 1,
  });

  const load = useCallback(() => {
    api<{ requests: Req[] }>("/provider/access-requests?status=PENDING_REVIEW")
      .then((r) => setReqs(r.requests))
      .catch(() => setReqs([]));
  }, []);
  useEffect(load, [load]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      load();
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-primary">Create a customer organisation</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            className={input}
            placeholder="Organisation name"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
          <input
            className={input}
            placeholder="Admin full name"
            value={f.adminName}
            onChange={(e) => setF({ ...f, adminName: e.target.value })}
          />
          <input
            className={input}
            placeholder="Admin email"
            type="email"
            value={f.adminEmail}
            onChange={(e) => setF({ ...f, adminEmail: e.target.value })}
          />
          <input
            className={input}
            placeholder="First password (optional, else emailed link)"
            type="password"
            value={f.adminPassword}
            onChange={(e) => setF({ ...f, adminPassword: e.target.value })}
          />
          <select
            className={input}
            value={f.plan}
            onChange={(e) => setF({ ...f, plan: e.target.value })}
          >
            {["FREE", "STARTER", "BUSINESS", "ENTERPRISE"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select
            className={input}
            value={f.edition}
            onChange={(e) => setF({ ...f, edition: e.target.value })}
          >
            <option value="EDUCATION">University</option>
            <option value="BUSINESS">Business</option>
          </select>
        </div>
        <div className="flex items-center gap-3">
          <label className="text-xs text-secondary">
            Paid months{" "}
            <input
              className={`${input} w-20`}
              type="number"
              min={0}
              max={36}
              value={f.months}
              onChange={(e) => setF({ ...f, months: Number(e.target.value) })}
            />
          </label>
          <button
            className={btn}
            disabled={
              busy || f.name.trim().length < 2 || f.adminName.trim().length < 2 || !f.adminEmail
            }
            onClick={() =>
              run(
                () =>
                  api(
                    "/provider/orgs",
                    json("POST", { ...f, adminPassword: f.adminPassword || undefined }),
                  ),
                `${f.name} created.`,
              )
            }
          >
            Create organisation
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-bold text-primary">
          Access requests awaiting review ({reqs.length})
        </h3>
        {reqs.length === 0 && <p className="text-sm text-secondary">Nothing pending.</p>}
        {reqs.map((r) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"
          >
            <div className="min-w-0 text-sm">
              <p className="font-bold">
                {r.organizationName}{" "}
                <span className="text-xs font-normal text-secondary">
                  · {r.edition === "BUSINESS" ? "Business" : "University"}
                </span>
              </p>
              <p className="text-xs text-secondary">
                {r.contactName} · {r.email}
                {r.phone ? ` · ${r.phone}` : ""}
                {r.expectedUsers ? ` · ~${r.expectedUsers} users` : ""}
              </p>
              {r.message && <p className="mt-1 text-xs">{r.message}</p>}
            </div>
            <div className="flex gap-2">
              <button
                className={btn}
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      api(
                        `/provider/access-requests/${r.id}/approve`,
                        json("POST", { plan: "STARTER", months: 1 }),
                      ),
                    `${r.organizationName} approved. Welcome email sent.`,
                  )
                }
              >
                Approve (Starter, 1 mo)
              </button>
              <button
                className={btn}
                disabled={busy}
                onClick={() =>
                  run(
                    () => api(`/provider/access-requests/${r.id}/reject`, json("POST", {})),
                    "Request rejected.",
                  )
                }
              >
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
      {msg && (
        <p className={`text-sm font-bold ${msg.ok ? "text-emerald-500" : "text-red-500"}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
