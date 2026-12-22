"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { AlertCircle, BookOpen, Trash2 } from "lucide-react";

type Article = {
  id: string;
  title: string;
  content: string;
  published: boolean;
  categoryId: string;
};
type Category = { id: string; name: string; slug: string; articles: Article[] };

const GOLD = "rgb(var(--color-accent))";
const tint = (a: number) => `rgb(var(--color-accent) / ${a})`;
const card: React.CSSProperties = {
  borderColor: tint(0.25),
  background: `linear-gradient(160deg, ${tint(0.09)}, ${tint(0.02)})`,
};
const input = "w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:ring-2";
const inputStyle = { borderColor: tint(0.35) };
const goldBtn = {
  background: `linear-gradient(135deg, rgb(var(--color-accent-hover)), ${GOLD})`,
  color: "rgb(var(--color-accent-text))",
};

export default function HelpAdminPage() {
  const [cats, setCats] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState({ name: "", slug: "" });
  const [art, setArt] = useState({ categoryId: "", title: "", content: "" });

  const load = useCallback(async () => {
    try {
      setCats((await api<{ data: Category[] }>("/admin/ops/help")).data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the help center.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function call(path: string, method: string, body?: unknown) {
    try {
      await api(`/admin/ops/help${path}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save.");
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <BookOpen size={26} style={{ color: GOLD }} /> Help center
        </h1>
        <p className="mt-1 text-sm opacity-70">
          eALIF only. What you write here appears in every organisation&apos;s Help page.
        </p>
      </header>
      {error && (
        <p className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">
          <AlertCircle size={16} /> {error}
        </p>
      )}

      <section className="space-y-2 rounded-2xl border p-4" style={card}>
        <h2 className="font-bold">New category</h2>
        <form
          className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void call("/categories", "POST", {
              name: cat.name,
              slug: cat.slug,
              order: cats.length,
            });
            setCat({ name: "", slug: "" });
          }}
        >
          <input
            className={input}
            style={inputStyle}
            placeholder="Name"
            value={cat.name}
            onChange={(e) => setCat({ ...cat, name: e.target.value })}
            required
          />
          <input
            className={input}
            style={inputStyle}
            placeholder="slug-like-this"
            value={cat.slug}
            onChange={(e) => setCat({ ...cat, slug: e.target.value })}
            required
          />
          <button className="rounded-xl px-4 py-2 text-sm font-bold" style={goldBtn}>
            Add
          </button>
        </form>
      </section>

      <section className="space-y-2 rounded-2xl border p-4" style={card}>
        <h2 className="font-bold">New article</h2>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void call("/articles", "POST", { ...art, published: true });
            setArt({ ...art, title: "", content: "" });
          }}
        >
          <select
            className={input}
            style={inputStyle}
            value={art.categoryId}
            onChange={(e) => setArt({ ...art, categoryId: e.target.value })}
            required
          >
            <option value="">Choose a category</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            className={input}
            style={inputStyle}
            placeholder="Title"
            value={art.title}
            onChange={(e) => setArt({ ...art, title: e.target.value })}
            required
          />
          <textarea
            className={input}
            style={inputStyle}
            rows={6}
            placeholder="Write the help text"
            value={art.content}
            onChange={(e) => setArt({ ...art, content: e.target.value })}
            required
          />
          <button className="rounded-xl px-4 py-2 text-sm font-bold" style={goldBtn}>
            Publish article
          </button>
        </form>
      </section>

      {cats.map((c) => (
        <section key={c.id} className="space-y-2 rounded-2xl border p-4" style={card}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">{c.name}</h2>
            <button
              type="button"
              onClick={() =>
                confirm(`Delete "${c.name}" and its articles?`) &&
                void call(`/categories/${c.id}`, "DELETE")
              }
              className="text-red-500"
              aria-label={`Delete ${c.name}`}
            >
              <Trash2 size={16} />
            </button>
          </div>
          {c.articles.length === 0 && <p className="text-sm opacity-60">No articles yet.</p>}
          {c.articles.map((a) => (
            <div
              key={a.id}
              className="flex items-start justify-between gap-3 rounded-xl border p-3"
              style={{ borderColor: tint(0.2) }}
            >
              <div className="min-w-0">
                <div className="font-semibold">{a.title}</div>
                <div className="line-clamp-2 text-xs opacity-60">{a.content}</div>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void call(`/articles/${a.id}`, "PATCH", { published: !a.published })
                  }
                  className="rounded-lg border px-2 py-1 text-xs font-bold"
                  style={{ borderColor: GOLD, color: GOLD }}
                >
                  {a.published ? "Published" : "Hidden"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    confirm("Delete this article?") && void call(`/articles/${a.id}`, "DELETE")
                  }
                  className="text-red-500"
                  aria-label={`Delete ${a.title}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
