"use client";

import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { termFor, type Edition } from "@/lib/i18n";

const ROLES: { key: string; base: string }[] = [
  { key: "DEAN", base: "Dean" },
  { key: "DEPUTY", base: "Deputy Dean" },
  { key: "FACULTY_COORDINATOR", base: "Faculty Coordinator" },
  { key: "LABS_COORDINATOR", base: "Labs Coordinator" },
  { key: "LAB_TECHNICIAN", base: "Lab Technician" },
  { key: "OFFICE_ADMIN", base: "Office Admin" },
  { key: "ADMINISTRATOR", base: "Administrator" },
];

/** Lets an organisation rename the fixed system roles. Display only: permissions stay tied to the role. */
export function RoleNames({
  edition,
  current,
  onSaved,
}: {
  edition: Edition;
  current: Record<string, string> | null | undefined;
  onSaved: () => void;
}) {
  const { setRoleLabels } = usePreferences();
  const [vals, setVals] = useState<Record<string, string>>(current ?? {});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (next: Record<string, string> | null) => {
    setBusy(true);
    setMsg(null);
    try {
      await api("/org", { method: "PATCH", body: JSON.stringify({ roleLabels: next }) });
      setRoleLabels(next);
      if (!next) setVals({});
      setMsg({ ok: true, text: next ? "Role names saved." : "Reset to defaults." });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-bold text-primary">
        <BadgeCheck size={18} className="text-accent" /> Role names
      </h2>
      <p className="text-sm text-secondary">
        Rename roles to match how your organisation talks. This changes what people see, not what
        they can do. Leave a box empty to use the default.
      </p>
      <div className="grid gap-3 rounded-2xl border border-border bg-app/40 p-5 sm:grid-cols-2">
        {ROLES.map((r) => (
          <label key={r.key} className="space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">
              {r.key.replace(/_/g, " ")}
            </span>
            <input
              value={vals[r.key] ?? ""}
              maxLength={40}
              placeholder={termFor(edition, r.base)}
              onChange={(e) => setVals({ ...vals, [r.key]: e.target.value })}
              className="w-full rounded-xl border border-border bg-app px-4 py-2.5 text-sm text-primary outline-none focus:border-accent"
            />
          </label>
        ))}
      </div>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(vals)}
          className="rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-black disabled:opacity-50"
        >
          Save names
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(null)}
          className="rounded-xl border border-border px-5 py-2.5 text-sm font-bold text-secondary disabled:opacity-50"
        >
          Reset
        </button>
      </div>
      {msg && (
        <p
          role="status"
          className={`text-sm font-bold ${msg.ok ? "text-emerald-500" : "text-red-400"}`}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
