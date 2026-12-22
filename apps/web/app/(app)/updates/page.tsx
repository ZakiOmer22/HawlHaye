"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Megaphone } from "lucide-react";

type Upd = {
  id: string;
  version: string;
  title: string;
  body: string;
  kind: string;
  stage: string;
  publishedAt: string | null;
  createdAt: string;
};
const GOLD = "rgb(var(--color-accent))";
const tint = (a: number) => `rgb(var(--color-accent) / ${a})`;
const SEEN_KEY = "hawl.updates.seen";

export default function UpdatesPage() {
  const [rows, setRows] = useState<Upd[] | null>(null);
  useEffect(() => {
    api<{ data: Upd[] }>("/updates")
      .then((r) => {
        setRows(r.data);
        try {
          if (r.data[0]) localStorage.setItem(SEEN_KEY, r.data[0].id);
        } catch {
          /* storage blocked: banner just shows again */
        }
      })
      .catch(() => setRows([]));
  }, []);
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Megaphone size={24} style={{ color: GOLD }} /> What&apos;s new
      </h1>
      {rows === null && <p className="text-sm opacity-60">Loading…</p>}
      {rows?.length === 0 && <p className="text-sm opacity-60">No updates yet.</p>}
      {rows?.map((u) => (
        <article
          key={u.id}
          className="rounded-2xl border p-4"
          style={{
            borderColor: tint(0.25),
            background: `linear-gradient(160deg, ${tint(0.09)}, ${tint(0.02)})`,
          }}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs opacity-70">
            <span
              className="rounded-full border px-2 py-0.5 font-bold"
              style={{ borderColor: GOLD, color: GOLD }}
            >
              {u.stage === "SANDBOX" ? "SANDBOX (only eALIF sees this)" : u.kind}
            </span>
            v{u.version} · {new Date(u.publishedAt ?? u.createdAt).toLocaleDateString()}
          </div>
          <h2 className="mt-1 text-lg font-bold">{u.title}</h2>
          <p className="text-sm whitespace-pre-wrap opacity-80">{u.body}</p>
        </article>
      ))}
    </div>
  );
}
