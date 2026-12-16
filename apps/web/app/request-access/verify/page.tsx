"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";

function Verify() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"working" | "ok" | "bad">(token ? "working" : "bad");

  useEffect(() => {
    if (!token) return;
    // POST (not GET) so mail scanners that pre-fetch links cannot confirm a request by accident.
    api("/access-requests/verify", { method: "POST", body: JSON.stringify({ token }) })
      .then(() => setState("ok"))
      .catch(() => setState("bad"));
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0F172A] px-6 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#334155] bg-[#1E293B] p-8 text-center">
        {state === "working" && <p>Confirming your email…</p>}
        {state === "ok" && (
          <>
            <p className="text-xl font-extrabold text-emerald-300">Request confirmed</p>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Our team will review it and contact you shortly.
            </p>
          </>
        )}
        {state === "bad" && (
          <>
            <p className="text-xl font-extrabold text-red-400">Link invalid or expired</p>
            <p className="mt-2 text-sm text-[#94A3B8]">Please submit your request again.</p>
            <Link href="/request-access" className="mt-4 inline-block font-bold text-[#e8bc69]">
              Request access
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}
