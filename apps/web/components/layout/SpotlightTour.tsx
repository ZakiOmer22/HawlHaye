"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  Kanban,
  KeyRound,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { roleLabel, termFor } from "@/lib/i18n";

type Me = {
  fullName: string;
  role: string;
  organization?: { name: string; logoUrl?: string | null } | null;
};

type Step = {
  key: string;
  title: string;
  lead: string;
  points: string[];
  icon: React.ReactNode;
  cta?: { href: string; label: string };
};

/**
 * First-run welcome. A two-pane dialog: a branded progress rail on the left, one idea at a time
 * on the right, and a closing "get set up" checklist. Shown once per account (server flag shared
 * with mobile). Replay any time with ?tour=1.
 */
export function SpotlightTour() {
  const { edition } = usePreferences();
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<"loading" | "needed" | "hidden">("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let cancelled = false;
    const forced = new URLSearchParams(window.location.search).get("tour") === "1";
    (async () => {
      try {
        if (!forced) {
          const res = await api<{ data: { completed: boolean } }>("/auth/onboarding");
          if (res.data.completed) return void (!cancelled && setStatus("hidden"));
        }
        const m = await api<{ data: Me }>("/auth/me")
          .then((r) => r.data)
          .catch(() => null);
        if (cancelled) return;
        setMe(m);
        setStatus("needed");
      } catch {
        if (!cancelled) setStatus("hidden");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const steps = useMemo<Step[]>(() => {
    const org = me?.organization?.name ?? "your workspace";
    const first = me?.fullName?.split(" ")[0] ?? "there";
    const role = me ? roleLabel(me.role, edition) : "";
    const canCreate = me ? me.role !== "LAB_TECHNICIAN" : false;
    const w = (s: string) => termFor(edition, s);
    const list: Step[] = [
      {
        key: "welcome",
        title: `Welcome, ${first}`,
        lead: `You're signed in to ${org}${role ? ` as ${role}` : ""}.`,
        points: [
          "One place to create, assign and track work.",
          "Everything is recorded, so nothing gets lost.",
          "This takes about 30 seconds. Replay it any time from Help.",
        ],
        icon: <Sparkles size={26} />,
      },
      {
        key: "board",
        title: "Work moves through stages",
        lead: "The Board shows every task by stage, from New to Completed.",
        points: [
          "Open a task to comment, attach files and change its status.",
          canCreate
            ? "Create tasks with a category, priority, due date and owner."
            : "My Tasks lists what is assigned to you. Submit for review when done.",
          "Press / anywhere to search by title or code.",
        ],
        icon: <Kanban size={26} />,
        cta: { href: "/board", label: "Open the Board" },
      },
      {
        key: "team",
        title: w("Delegate and review"),
        lead: w("Work flows down the reporting line and back up for approval."),
        points: [
          w("Leaders delegate to coordinators and technicians."),
          "Submitted work lands in the Review queue for sign-off.",
          "Daily reports roll up automatically.",
        ],
        icon: <Users size={26} />,
      },
      {
        key: "notify",
        title: "Stay in the loop",
        lead: "You hear about it the moment something changes.",
        points: [
          "Assignments, comments and approvals arrive as notifications.",
          "The bell in the top bar keeps your unread count.",
          "Every action is written to an audit trail.",
        ],
        icon: <Bell size={26} />,
      },
      {
        key: "secure",
        title: "Lock down your account",
        lead: "Two minutes now saves a bad day later.",
        points: [
          "Add a passkey to sign in with your fingerprint, face or screen lock.",
          "Or turn on two-factor authentication.",
          "Pick your language and theme from the top bar.",
        ],
        icon: <ShieldCheck size={26} />,
        cta: { href: "/profile/security", label: "Open security settings" },
      },
    ];
    return list;
  }, [me, edition]);

  const last = i === steps.length - 1;
  const step = steps[Math.min(i, steps.length - 1)]!;

  const finish = useCallback(async () => {
    setBusy(true);
    try {
      await api("/auth/onboarding/complete", { method: "POST" });
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
      setStatus("hidden");
      window.dispatchEvent(new CustomEvent("tour-confetti"));
    }
  }, []);

  useEffect(() => {
    if (status !== "needed") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void finish();
      if (e.key === "ArrowRight") setI((p) => Math.min(p + 1, steps.length - 1));
      if (e.key === "ArrowLeft") setI((p) => Math.max(p - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, finish, steps.length]);

  if (!mounted || status !== "needed") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome"
      className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-border bg-surface shadow-2xl sm:rounded-3xl md:flex-row">
        {/* Rail */}
        <aside className="relative shrink-0 overflow-hidden bg-gradient-to-br from-accent/30 via-accent/10 to-transparent p-6 md:w-72 md:p-8">
          <div className="mb-6 flex items-center gap-3">
            {me?.organization?.logoUrl ? (
              <img
                src={me.organization.logoUrl}
                alt=""
                className="h-10 w-10 rounded-xl bg-white object-contain p-1"
              />
            ) : (
              <Image src="/logo.png" alt="" width={40} height={40} className="rounded-xl" />
            )}
            <span className="line-clamp-2 text-sm font-extrabold text-primary">
              {me?.organization?.name ?? "HAWLHAYE"}
            </span>
          </div>
          <ol className="hidden space-y-1 md:block">
            {steps.map((s, k) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => setI(k)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start text-sm font-bold transition ${
                    k === i ? "bg-surface text-primary shadow" : "text-secondary hover:text-primary"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] ${
                      k < i
                        ? "bg-emerald-500 text-white"
                        : k === i
                          ? "bg-accent text-black"
                          : "border border-border"
                    }`}
                  >
                    {k < i ? <Check size={13} /> : k + 1}
                  </span>
                  <span className="truncate">{s.title.split(",")[0]}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="flex gap-1.5 md:hidden">
            {steps.map((s, k) => (
              <span
                key={s.key}
                className={`h-1.5 flex-1 rounded-full ${k <= i ? "bg-accent" : "bg-border"}`}
              />
            ))}
          </div>
        </aside>

        {/* Content */}
        <section className="relative flex min-h-0 flex-1 flex-col p-6 md:p-10">
          <button
            type="button"
            onClick={() => void finish()}
            aria-label="Skip tour"
            className="absolute end-4 top-4 rounded-lg p-2 text-muted hover:text-primary"
          >
            <X size={18} />
          </button>
          <div className="flex-1 overflow-y-auto">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
              {step.icon}
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-accent">
              Step {i + 1} of {steps.length}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-primary md:text-3xl">{step.title}</h2>
            <p className="mt-3 text-base text-secondary">{step.lead}</p>
            <ul className="mt-5 space-y-2.5">
              {step.points.map((p) => (
                <li key={p} className="flex items-start gap-3 text-sm text-primary">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                    <Check size={12} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
            {step.cta && (
              <Link
                href={step.cta.href}
                onClick={() => void finish()}
                className="mt-6 inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-primary hover:border-accent"
              >
                {step.key === "secure" ? <KeyRound size={15} /> : <Kanban size={15} />}
                {step.cta.label}
              </Link>
            )}
          </div>
          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => (i === 0 ? void finish() : setI(i - 1))}
              className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-bold text-secondary hover:text-primary"
            >
              {i === 0 ? (
                "Skip for now"
              ) : (
                <>
                  <ChevronLeft size={16} /> Back
                </>
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => (last ? void finish() : setI(i + 1))}
              className="flex items-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-extrabold text-black shadow-lg transition hover:brightness-110 disabled:opacity-60"
            >
              {last ? (
                <>
                  <Rocket size={16} /> Let&apos;s go
                </>
              ) : (
                <>
                  Continue <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
