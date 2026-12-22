"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Megaphone, X } from "lucide-react";
import { api } from "@/lib/api";

type Upd = { id: string; version: string; title: string; stage: string };
const SEEN_KEY = "hawl.updates.seen";

/** Shows the newest released platform update once, until the person opens What's new or dismisses it. */
export function UpdateBanner() {
  const [upd, setUpd] = useState<Upd | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ data: Upd[] }>("/updates")
      .then((r) => {
        const top = r.data[0];
        if (!alive || !top) return;
        let seen: string | null = null;
        try {
          seen = localStorage.getItem(SEEN_KEY);
        } catch {
          /* storage blocked */
        }
        if (seen !== top.id) setUpd(top);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!upd) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, upd.id);
    } catch {
      /* storage blocked */
    }
    setUpd(null);
  };
  return (
    <div
      role="status"
      className="flex items-center gap-3 px-4 py-2 text-sm"
      style={{
        background:
          "linear-gradient(90deg, rgb(var(--color-accent) / 0.18), rgb(var(--color-accent) / 0.05))",
        borderBottom: "1px solid rgb(var(--color-accent) / 0.3)",
      }}
    >
      <Megaphone size={16} style={{ color: "rgb(var(--color-accent))" }} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        <b>{upd.stage === "SANDBOX" ? "Sandbox: " : "New: "}</b>
        {upd.title} <span className="opacity-60">(v{upd.version})</span>
      </span>
      <Link
        href="/updates"
        onClick={dismiss}
        className="shrink-0 font-bold underline"
        style={{ color: "rgb(var(--color-accent))" }}
      >
        See what&apos;s new
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="shrink-0 opacity-70 hover:opacity-100"
      >
        <X size={16} />
      </button>
    </div>
  );
}
