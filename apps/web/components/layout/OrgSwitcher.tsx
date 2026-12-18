"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, ChevronDown, Search, Check } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";

type SwitchState = {
  canSwitch: boolean;
  home: { id: string; name: string } | null;
  activeOrgId: string | null;
  children: { id: string; name: string }[];
};

export function OrgSwitcher({
  enabled,
  variant = "header",
}: {
  enabled: boolean;
  variant?: "header" | "drawer";
}) {
  const { t } = usePreferences();
  const [state, setState] = useState<SwitchState | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    api<SwitchState>("/org/switch")
      .then(setState)
      .catch(() => setState(null));
  }, [enabled]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!state?.canSwitch) return null;

  const activeId = state.activeOrgId ?? "";
  const homeName = state.home?.name ?? t("org.switch.home");
  const activeName =
    state.children.find((c) => c.id === activeId)?.name ?? homeName;

  const options = [
    { id: "", name: homeName, isHome: true },
    ...state.children.map((c) => ({ id: c.id, name: c.name, isHome: false })),
  ];
  const filtered = options.filter((o) =>
    o.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  async function change(value: string) {
    if (busy) return;
    setError(null);
    if (value === activeId) {
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      await api("/org/switch", {
        method: "POST",
        body: JSON.stringify({ orgId: value || null }),
      });
      window.location.reload();
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === "two_factor_required"
          ? t("org.switch.need2fa")
          : t("org.switch.error"),
      );
      setBusy(false);
    }
  }

  const isDrawer = variant === "drawer";

  return (
    <div
      ref={ref}
      className={
        isDrawer ? "relative w-full" : "relative flex items-center flex-shrink-0"
      }
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        className={
          isDrawer
            ? "flex items-center justify-between gap-2 w-full rounded-xl border border-[#334155] bg-[#1E293B] px-4 py-3 text-sm font-bold text-[#CBD5E1] hover:text-white transition"
            : "flex items-center gap-2 rounded-lg border border-[#334155] bg-[#1E293B] px-3 py-1.5 text-xs font-bold text-[#CBD5E1] hover:text-white hover:border-[#475569] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] max-w-[12rem]"
        }
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Building2 size={14} className="text-[var(--accent)] shrink-0" />
          <span className="truncate">{activeName}</span>
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          className={
            isDrawer
              ? "mt-2 w-full rounded-xl border border-[#334155] bg-[#0F172A] shadow-2xl overflow-hidden z-50"
              : "absolute right-0 top-full mt-2 w-72 rounded-xl border border-[#334155] bg-[#1E293B] shadow-2xl overflow-hidden z-50"
          }
        >
          <div className="p-2 border-b border-[#334155]">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
                placeholder={`${t("org.switch.label")}...`}
                className="w-full rounded-lg border border-[#334155] bg-[#0F172A] py-2 pl-8 pr-3 text-xs font-medium text-white placeholder-[#64748B] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#94A3B8]">
                No organisations found
              </p>
            ) : (
              filtered.map((o) => {
                const selected = o.id === activeId;
                return (
                  <button
                    key={o.id || "home"}
                    type="button"
                    disabled={busy}
                    onClick={() => void change(o.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold transition ${
                      selected
                        ? "bg-[rgba(var(--accent-rgb),0.15)] text-[var(--accent)]"
                        : "text-[#CBD5E1] hover:bg-[#0F172A] hover:text-white"
                    }`}
                  >
                    <span className="truncate">{o.name}</span>
                    {selected && <Check size={14} className="shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="px-3 py-2 text-xs text-red-300 border-t border-[#334155]"
            >
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
