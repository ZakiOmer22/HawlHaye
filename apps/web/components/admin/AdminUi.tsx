"use client";

import { createContext, useContext, type ReactNode } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";

/** Shared building blocks so the Security and Backups pages look and behave the same. */

const EmbeddedCtx = createContext(false);
/** Wrap a page in this to show it inside another page (for example a Settings tab): no outer title or padding. */
export const EmbeddedProvider = EmbeddedCtx.Provider;

export function AdminPage({
  eyebrow,
  title,
  subtitle,
  actions,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const embedded = useContext(EmbeddedCtx);
  if (embedded) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-3xl text-sm text-secondary">{subtitle}</p>
          {actions}
        </div>
        {children}
      </div>
    );
  }
  return (
    <div className="w-full max-w-[1400px] mx-auto p-4 md:p-8 space-y-6 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-accent">
            {eyebrow}
          </p>
          <h1 className="mt-1 text-3xl font-black text-primary">{title}</h1>
          <p className="mt-2 max-w-3xl text-sm text-secondary">{subtitle}</p>
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}

export function Card({
  title,
  icon,
  right,
  children,
}: {
  title?: string;
  icon?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-panel p-5 space-y-4">
      {(title || right) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className="flex items-center gap-2 text-lg font-black text-primary">
              {icon} {title}
            </h2>
          )}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Banner({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  const cls =
    kind === "error"
      ? "border-red-500/40 bg-red-500/10 text-red-500"
      : "border-green-500/40 bg-green-500/10 text-green-500";
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold ${cls}`}
    >
      {kind === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />} {children}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="flex gap-1 rounded-xl border border-border bg-panel p-1 w-fit max-w-full overflow-x-auto"
    >
      {tabs.map((tb) => (
        <button
          key={tb.id}
          role="tab"
          aria-selected={value === tb.id}
          onClick={() => onChange(tb.id)}
          className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-bold transition ${value === tb.id ? "bg-accent text-black" : "text-secondary hover:text-primary"}`}
        >
          {tb.label}
        </button>
      ))}
    </div>
  );
}

export const inputCls =
  "mt-1 w-full rounded-lg border border-border bg-panel-hover px-3 py-2 text-sm text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
export const btnPrimary =
  "flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-black text-black disabled:opacity-50";
export const btnGhost =
  "flex items-center gap-2 rounded-xl border border-border bg-panel-hover px-4 py-2 text-sm font-bold text-primary disabled:opacity-50";

export function Stat({ label, value, cls }: { label: string; value: ReactNode; cls?: string }) {
  return (
    <div className="rounded-xl border border-border bg-panel-hover p-3 text-center">
      <p className={`text-2xl font-black ${cls ?? "text-primary"}`}>{value}</p>
      <p className="text-xs font-bold text-secondary">{label}</p>
    </div>
  );
}
