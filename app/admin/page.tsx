"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabaseClient } from "../../lib/supabaseClient";

type Article = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  published: boolean;
  created_at: string | null;
};

type AlertState = {
  type: "success" | "error";
  text: string;
} | null;

const normalizeSlug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

export default function Admin() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const [articles, setArticles] = useState<Article[]>([]);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [published, setPublished] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [alert, setAlert] = useState<AlertState>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeActionId, setActiveActionId] = useState<string | null>(null);

  const isReadOnly = useMemo(() => !user || isSaving, [user, isSaving]);

  const fetchArticles = async () => {
    const { data, error } = await supabaseClient
      .from("articles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setAlert({ type: "error", text: error.message });
      return;
    }

    setArticles(data ?? []);
  };

  useEffect(() => {
    const initAuth = async () => {
      const {
        data: { session },
      } = await supabaseClient.auth.getSession();

      if (!session?.user) {
        router.replace("/login");
        return;
      }

      setUser(session.user);
      setIsAuthLoading(false);

      setIsFetching(true);
      await fetchArticles();
      setIsFetching(false);
    };

    initAuth();

    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);

      if (!nextUser) {
        router.replace("/login");
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [router]);

  const resetForm = () => {
    setTitle("");
    setSlug("");
    setExcerpt("");
    setContent("");
    setPublished(false);
    setEditingId(null);
  };

  const handleCancelEdit = () => {
    resetForm();
    setAlert(null);
  };

  const findDuplicateSlug = async (normalizedSlug: string) => {
    const { data, error } = await supabaseClient
      .from("articles")
      .select("id")
      .eq("slug", normalizedSlug)
      .maybeSingle();

    if (error) {
      return { duplicateId: null, error: error.message };
    }

    if (!data) {
      return { duplicateId: null, error: null };
    }

    if (editingId && data.id === editingId) {
      return { duplicateId: null, error: null };
    }

    return { duplicateId: data.id, error: null };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      setAlert({ type: "error", text: "Authentication required." });
      router.replace("/login");
      return;
    }

    setAlert(null);
    setIsSaving(true);

    const normalizedSlug = normalizeSlug(slug);

    if (!normalizedSlug) {
      setAlert({ type: "error", text: "Slug is required." });
      setIsSaving(false);
      return;
    }

    const { duplicateId, error: duplicateCheckError } =
      await findDuplicateSlug(normalizedSlug);

    if (duplicateCheckError) {
      setAlert({ type: "error", text: duplicateCheckError });
      setIsSaving(false);
      return;
    }

    if (duplicateId) {
      setAlert({
        type: "error",
        text: "An article with this slug already exists.",
      });
      setIsSaving(false);
      return;
    }

    if (editingId) {
      const { error } = await supabaseClient
        .from("articles")
        .update({
          title,
          slug: normalizedSlug,
          excerpt,
          content,
          published,
        })
        .eq("id", editingId);

      if (error) {
        setAlert({ type: "error", text: error.message });
        setIsSaving(false);
        return;
      }

      setAlert({ type: "success", text: "Article updated successfully." });
    } else {
      const { error } = await supabaseClient.from("articles").insert([
        {
          title,
          slug: normalizedSlug,
          excerpt,
          content,
          published,
        },
      ]);

      if (error) {
        setAlert({ type: "error", text: error.message });
        setIsSaving(false);
        return;
      }

      setAlert({ type: "success", text: "Article created successfully." });
    }

    resetForm();
    await fetchArticles();
    setIsSaving(false);
  };

  const handleDelete = async (id: string) => {
    if (!user) {
      setAlert({ type: "error", text: "Authentication required." });
      return;
    }

    const confirmDelete = window.confirm(
      "Are you sure you want to delete this article?"
    );
    if (!confirmDelete) return;

    setAlert(null);
    setIsSaving(true);
    setActiveActionId(id);

    const { error } = await supabaseClient.from("articles").delete().eq("id", id);

    if (error) {
      setAlert({ type: "error", text: error.message });
      setIsSaving(false);
      setActiveActionId(null);
      return;
    }

    setAlert({ type: "success", text: "Article deleted successfully." });
    await fetchArticles();
    setIsSaving(false);
    setActiveActionId(null);
  };

  const togglePublish = async (article: Article) => {
    if (!user) {
      setAlert({ type: "error", text: "Authentication required." });
      return;
    }

    setAlert(null);
    setIsSaving(true);
    setActiveActionId(article.id);

    const { error } = await supabaseClient
      .from("articles")
      .update({ published: !article.published })
      .eq("id", article.id);

    if (error) {
      setAlert({ type: "error", text: error.message });
      setIsSaving(false);
      setActiveActionId(null);
      return;
    }

    setAlert({
      type: "success",
      text: article.published
        ? "Article moved to draft."
        : "Article published successfully.",
    });
    await fetchArticles();
    setIsSaving(false);
    setActiveActionId(null);
  };

  const startEdit = (article: Article) => {
    setAlert(null);
    setEditingId(article.id);
    setTitle(article.title);
    setSlug(article.slug);
    setExcerpt(article.excerpt);
    setContent(article.content);
    setPublished(article.published);
  };

  const handleLogout = async () => {
    setIsSaving(true);
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      setAlert({ type: "error", text: error.message });
      setIsSaving(false);
      return;
    }

    router.replace("/login");
    router.refresh();
  };

  const formatDate = (value: string | null) => {
    if (!value) return "N/A";
    return new Date(value).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
    });
  };

  if (isAuthLoading) {
    return (
      <main className="max-w-6xl mx-auto px-6 py-12">
        <p className="text-sm text-black/70">Checking authentication...</p>
      </main>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <main className="max-w-6xl mx-auto px-6 py-12 space-y-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-4xl font-serif font-bold tracking-tight">
          Admin Dashboard
        </h1>
        <button
          type="button"
          onClick={handleLogout}
          disabled={isSaving}
          className="border border-black px-4 py-2 text-sm font-semibold hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Logout
        </button>
      </header>

      <section className="border border-black/15 bg-white p-6 md:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            {editingId ? "Edit Article" : "Create Article"}
          </h2>
          {editingId && (
            <span className="text-sm border border-black px-2 py-1">
              Editing mode
            </span>
          )}
        </div>

        {alert && (
          <div
            className={`border p-3 text-sm ${
              alert.type === "success"
                ? "border-black bg-black text-white"
                : "border-black bg-white text-black"
            }`}
          >
            {alert.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label className="text-sm font-medium">Title</label>
            <input
              type="text"
              placeholder="Article title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border border-black/30 px-3 py-2 focus:border-black outline-none"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Slug</label>
            <input
              type="text"
              placeholder="article-slug"
              value={slug}
              onChange={(e) => setSlug(normalizeSlug(e.target.value))}
              className="w-full border border-black/30 px-3 py-2 focus:border-black outline-none"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Excerpt</label>
            <textarea
              placeholder="Short summary"
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              className="w-full border border-black/30 px-3 py-2 focus:border-black outline-none"
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Content</label>
            <textarea
              placeholder="Write the full article content..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full border border-black/30 px-3 py-2 focus:border-black outline-none min-h-52"
              rows={10}
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="h-4 w-4 border-black/40"
            />
            Published
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isReadOnly}
              className="border border-black px-5 py-2 text-sm font-semibold bg-black text-white hover:bg-white hover:text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving
                ? editingId
                  ? "Updating..."
                  : "Creating..."
                : editingId
                  ? "Update Article"
                  : "Create Article"}
            </button>

            <button
              type="button"
              onClick={handleCancelEdit}
              disabled={isReadOnly || !editingId}
              className="border border-black px-5 py-2 text-sm font-semibold hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Cancel Edit
            </button>
          </div>
        </form>
      </section>

      <section className="border border-black/15 bg-white p-6 md:p-8 space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">
          Article Management
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-black/20 text-sm">
                <th className="py-3 pr-3 font-semibold">Title</th>
                <th className="py-3 pr-3 font-semibold">Slug</th>
                <th className="py-3 pr-3 font-semibold">Status</th>
                <th className="py-3 pr-3 font-semibold">Created</th>
                <th className="py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isFetching ? (
                <tr>
                  <td className="py-6 text-sm text-black/70" colSpan={5}>
                    Loading articles...
                  </td>
                </tr>
              ) : articles.length === 0 ? (
                <tr>
                  <td className="py-6 text-sm text-black/70" colSpan={5}>
                    No articles yet. Create your first article above.
                  </td>
                </tr>
              ) : (
                articles.map((article) => (
                  <tr
                    key={article.id}
                    className="border-b border-black/10 text-sm hover:bg-black/[0.03] transition-colors"
                  >
                    <td className="py-3 pr-3 font-medium">{article.title}</td>
                    <td className="py-3 pr-3 text-black/70">{article.slug}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium border ${
                          article.published
                            ? "border-green-700 bg-green-100 text-green-800"
                            : "border-neutral-400 bg-neutral-100 text-neutral-700"
                        }`}
                      >
                        {article.published ? "Published" : "Draft"}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-black/70">
                      {formatDate(article.created_at)}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(article)}
                          disabled={isReadOnly}
                          className="border border-black px-2.5 py-1 hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(article.id)}
                          disabled={isReadOnly}
                          className="border border-black px-2.5 py-1 hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isSaving && activeActionId === article.id
                            ? "Working..."
                            : "Delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePublish(article)}
                          disabled={isReadOnly}
                          className="border border-black px-2.5 py-1 hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {article.published ? "Unpublish" : "Publish"}
                        </button>
                        <a
                          href={`/articles/${article.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="border border-black px-2.5 py-1 hover:bg-black hover:text-white transition-colors"
                        >
                          View
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
