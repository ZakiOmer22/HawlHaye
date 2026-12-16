"use client";

import { useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";

const field =
  "w-full rounded-xl border border-[#334155] bg-[#1E293B] py-3 px-4 text-base text-white placeholder-[#64748B] outline-none transition focus:border-[#e8bc69] focus:ring-1 focus:ring-[#e8bc69]";
const label = "block text-xs font-extrabold uppercase tracking-[0.15em] text-[#94A3B8] mb-2";

export default function RequestAccessPage() {
  const [f, setF] = useState({
    organizationName: "",
    contactName: "",
    email: "",
    phone: "",
    edition: "EDUCATION" as "EDUCATION" | "BUSINESS",
    expectedUsers: "",
    message: "",
    website: "", // honeypot
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api("/access-requests", {
        method: "POST",
        body: JSON.stringify({
          organizationName: f.organizationName,
          contactName: f.contactName,
          email: f.email,
          phone: f.phone || undefined,
          edition: f.edition,
          expectedUsers: f.expectedUsers ? Number(f.expectedUsers) : undefined,
          message: f.message || undefined,
          website: f.website || undefined,
        }),
      });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "too_many_requests"
          ? "Too many requests. Please try again later."
          : err instanceof ApiError
            ? err.message
            : "Could not reach the server.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0F172A] px-6 py-12 text-white">
      <div className="mx-auto w-full max-w-lg">
        <Link href="/login" className="text-sm font-bold text-[#e8bc69] hover:text-[#f1cf8b]">
          ← Back to sign in
        </Link>
        <h1 className="mt-6 text-3xl font-black sm:text-4xl">Request access</h1>
        <p className="mt-3 text-[#94A3B8]">
          HAWLHAYE is provided by eALIF to subscribed organisations. Tell us about yours, confirm
          your email, and our team will review the request and contact you with pricing and
          activation.
        </p>

        {done ? (
          <div className="mt-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6">
            <p className="text-lg font-extrabold text-emerald-300">Check your email</p>
            <p className="mt-2 text-sm text-emerald-100/80">
              We sent a confirmation link to <strong>{f.email}</strong>. Your request reaches our
              team once you confirm it.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-5">
            <div>
              <label className={label} htmlFor="org">
                Organisation
              </label>
              <input
                id="org"
                required
                minLength={2}
                maxLength={120}
                className={field}
                value={f.organizationName}
                onChange={set("organizationName")}
              />
            </div>
            <div>
              <label className={label}>Type</label>
              <select className={field} value={f.edition} onChange={set("edition")}>
                <option value="EDUCATION">University / faculties</option>
                <option value="BUSINESS">Business / company</option>
              </select>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="cn">
                  Your name
                </label>
                <input
                  id="cn"
                  required
                  minLength={2}
                  maxLength={120}
                  className={field}
                  value={f.contactName}
                  onChange={set("contactName")}
                />
              </div>
              <div>
                <label className={label} htmlFor="ph">
                  Phone
                </label>
                <input
                  id="ph"
                  type="tel"
                  maxLength={30}
                  className={field}
                  value={f.phone}
                  onChange={set("phone")}
                  placeholder="+252…"
                />
              </div>
            </div>
            <div>
              <label className={label} htmlFor="em">
                Work email
              </label>
              <input
                id="em"
                type="email"
                required
                maxLength={254}
                className={field}
                value={f.email}
                onChange={set("email")}
              />
            </div>
            <div>
              <label className={label} htmlFor="eu">
                Expected users
              </label>
              <input
                id="eu"
                type="number"
                min={1}
                max={100000}
                className={field}
                value={f.expectedUsers}
                onChange={set("expectedUsers")}
              />
            </div>
            <div>
              <label className={label} htmlFor="msg">
                Anything we should know?
              </label>
              <textarea
                id="msg"
                rows={3}
                maxLength={1000}
                className={field}
                value={f.message}
                onChange={set("message")}
              />
            </div>
            {/* Honeypot: hidden from people, bots fill it. */}
            <div
              aria-hidden="true"
              style={{ position: "absolute", left: "-9999px", height: 0, overflow: "hidden" }}
            >
              <label>
                Website
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  value={f.website}
                  onChange={set("website")}
                />
              </label>
            </div>
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-400"
              >
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#e8bc69] px-5 py-4 text-base font-extrabold text-[#0F172A] transition hover:bg-[#f1cf8b] disabled:opacity-50"
            >
              {busy ? "Sending..." : "Send request"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
