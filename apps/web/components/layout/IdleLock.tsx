"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { api } from "@/lib/api";

const IDLE_MS = 5 * 60_000;
const LOCK_KEY = "hawl.locked";
const ACTIVE_KEY = "hawl.lastActive";

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function write(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage blocked: lock still works for this tab */
  }
}

/** Covers the screen after 5 minutes without activity. The password unlocks it; nothing is lost. */
export function IdleLock({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const [locked, setLocked] = useState(false);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const lastWrite = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const lock = useCallback(() => {
    write(LOCK_KEY, "1");
    setLocked(true);
  }, []);

  useEffect(() => {
    // A reload or a second tab must not be a way around the lock.
    const last = Number(read(ACTIVE_KEY) ?? 0);
    if (read(LOCK_KEY) === "1" || (last && Date.now() - last > IDLE_MS)) lock();
    write(ACTIVE_KEY, String(Date.now()));

    const touch = () => {
      if (read(LOCK_KEY) === "1") return;
      const now = Date.now();
      if (now - lastWrite.current > 5_000) {
        lastWrite.current = now;
        write(ACTIVE_KEY, String(now));
      }
    };
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const tick = setInterval(() => {
      if (read(LOCK_KEY) === "1") return setLocked(true);
      const last2 = Number(read(ACTIVE_KEY) ?? Date.now());
      if (Date.now() - last2 > IDLE_MS) lock();
    }, 10_000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCK_KEY) setLocked(e.newValue === "1");
    };
    window.addEventListener("storage", onStorage);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(tick);
      window.removeEventListener("storage", onStorage);
    };
  }, [lock]);

  useEffect(() => {
    if (locked) setTimeout(() => input.current?.focus(), 50);
  }, [locked]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/auth/unlock", { method: "POST", body: JSON.stringify({ password: pw }) });
      setPw("");
      write(LOCK_KEY, null);
      write(ACTIVE_KEY, String(Date.now()));
      setLocked(false);
    } catch {
      setErr("That password is not right. Try again, or sign out.");
    } finally {
      setBusy(false);
    }
  }

  if (!locked) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Screen locked"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-xl"
      style={{ background: "rgb(var(--color-app) / 0.92)" }}
    >
      <form
        onSubmit={unlock}
        className="w-full max-w-sm space-y-4 rounded-2xl border p-6 text-center shadow-2xl"
        style={{
          borderColor: "rgb(var(--color-accent) / 0.4)",
          background:
            "linear-gradient(160deg, rgb(var(--color-accent) / 0.12), rgb(var(--color-app)))",
        }}
      >
        <div
          className="mx-auto flex h-14 w-14 items-center justify-center rounded-full"
          style={{
            background:
              "linear-gradient(135deg, rgb(var(--color-accent-hover)), rgb(var(--color-accent)))",
            color: "rgb(var(--color-accent-text))",
          }}
        >
          <Lock size={26} />
        </div>
        <div>
          <h2 className="text-lg font-bold" style={{ color: "rgb(var(--color-text-primary))" }}>
            Screen locked
          </h2>
          <p className="text-sm opacity-70">
            You were away for a while, {name}. Enter your password to continue.
          </p>
        </div>
        <input
          ref={input}
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Password"
          className="w-full rounded-lg border bg-transparent px-3 py-2"
          style={{ borderColor: "rgb(var(--color-accent) / 0.4)" }}
          required
        />
        {err && (
          <p role="alert" className="text-sm text-red-500">
            {err}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !pw}
          className="w-full rounded-lg px-4 py-2 font-bold disabled:opacity-50"
          style={{
            background:
              "linear-gradient(135deg, rgb(var(--color-accent-hover)), rgb(var(--color-accent)))",
            color: "rgb(var(--color-accent-text))",
          }}
        >
          {busy ? "Checking…" : "Unlock"}
        </button>
        <button
          type="button"
          onClick={() => {
            write(LOCK_KEY, null);
            onSignOut();
          }}
          className="text-sm underline opacity-70"
        >
          Sign out instead
        </button>
      </form>
    </div>
  );
}
