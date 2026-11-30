"use client";

import Link from "next/link";
import { FileQuestion, ArrowLeft, Home } from "lucide-react";

const css = `
@keyframes nf-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes nf-pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes nf-spin-rev{to{transform:rotate(-360deg)}}
.nf-up{animation:nf-up .7s ease both}
.nf-pop{animation:nf-pop .5s ease .3s both}
.nf-spin-rev{animation:nf-spin-rev 15s linear infinite}
@media (prefers-reduced-motion:reduce){.nf-up,.nf-pop,.nf-spin-rev{animation:none}}
`;

export function NotFoundContent() {
  return (
    <div className="relative flex min-h-[70vh] flex-col items-center justify-center overflow-hidden px-4 text-center">
      <style>{css}</style>
      <div className="pointer-events-none absolute left-1/4 top-1/4 h-64 w-64 animate-pulse rounded-full bg-accent/20 blur-[100px]" />
      <div className="pointer-events-none absolute bottom-1/4 right-1/4 h-64 w-64 animate-pulse rounded-full bg-blue-500/10 blur-[100px]" />

      <div className="relative mb-10 flex h-40 w-40 items-center justify-center">
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-dashed border-accent/30 [animation-duration:10s]" />
        <div className="nf-spin-rev absolute inset-4 rounded-full border-2 border-accent/20" />
        <div className="absolute inset-8 animate-pulse rounded-full bg-accent/10 shadow-[0_0_40px_rgba(232,188,105,0.3)]" />
        <FileQuestion className="relative z-10 h-20 w-20 animate-bounce text-accent" />
        <div className="nf-pop absolute -bottom-4 -right-4 flex h-12 w-12 items-center justify-center rounded-full border-2 border-border bg-panel text-xl font-black text-primary shadow-xl">
          404
        </div>
      </div>

      <h1 className="nf-up mb-4 text-4xl font-black tracking-tight text-primary md:text-5xl">
        Page Not Found
      </h1>
      <p className="nf-up mx-auto mb-10 max-w-md text-base leading-relaxed text-secondary">
        The page you are looking for doesn&apos;t exist, has been moved, or you don&apos;t have
        permission to view it.
      </p>

      <div className="nf-up relative z-10 flex flex-col items-center gap-4 sm:flex-row">
        <Link
          href="/board"
          className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-8 py-3.5 text-sm font-bold text-accent-text shadow-sm transition-all duration-300 hover:scale-105 hover:shadow-[0_0_20px_rgba(232,188,105,0.4)] active:scale-95 sm:w-auto"
        >
          <Home
            size={18}
            className="transition-transform duration-300 group-hover:-translate-y-1"
          />
          Go to Board
        </Link>
        <button
          type="button"
          onClick={() => window.history.back()}
          className="group inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-panel px-8 py-3.5 text-sm font-bold text-primary shadow-sm transition-all duration-300 hover:scale-105 hover:border-accent/40 hover:bg-app active:scale-95 sm:w-auto"
        >
          <ArrowLeft
            size={18}
            className="transition-transform duration-300 group-hover:-translate-x-1"
          />
          Go Back
        </button>
      </div>
    </div>
  );
}
