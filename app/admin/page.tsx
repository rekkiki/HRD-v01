"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabaseClient } from "../../lib/supabaseClient";
import RichTextEditor from "./components/RichTextEditor";

type Article = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  published: boolean;
  featured_image: string | null;
  meta_title: string | null;
  meta_description: string | null;
  views: number | null;
  created_at: string | null;
  updated_at: string | null;
};

type ToastState = {
  type: "success" | "error";
  text: string;
} | null;

type AuthorMeta = {
  name: string;
  role: string;
  credentials: string;
  verification: string;
};

const STORAGE_BUCKET = "images";
const AUTHOR_META_PREFIX = "HRD_AUTHOR_META:";

const sanitizeHtml = (html: string) =>
  html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/\son\w+='[^']*'/gi, "")
    .replace(/javascript:/gi, "");

const parseAuthorMetaFromContent = (rawContent: string) => {
  const match = rawContent.match(/<!--HRD_AUTHOR_META:([^>]*)-->/);
  if (!match) {
    return {
      meta: { name: "", role: "", credentials: "", verification: "" } as AuthorMeta,
      content: rawContent,
    };
  }

  const encoded = match[1] || "";
  let meta: AuthorMeta = { name: "", role: "", credentials: "", verification: "" };

  try {
    const parsed = JSON.parse(decodeURIComponent(encoded)) as Partial<AuthorMeta>;
    meta = {
      name: parsed.name?.trim() || "",
      role: parsed.role?.trim() || "",
      credentials: parsed.credentials?.trim() || "",
      verification: parsed.verification?.trim() || "",
    };
  } catch {
    meta = { name: "", role: "", credentials: "", verification: "" };
  }

  const cleanContent = rawContent.replace(match[0], "").trim();
  return { meta, content: cleanContent };
};

const buildContentWithAuthorMeta = (bodyContent: string, meta: AuthorMeta) => {
  const normalizedMeta: AuthorMeta = {
    name: meta.name.trim(),
    role: meta.role.trim(),
    credentials: meta.credentials.trim(),
    verification: meta.verification.trim(),
  };

  const hasAnyMeta = Object.values(normalizedMeta).some(Boolean);
  if (!hasAnyMeta) return bodyContent.trim();

  const encodedMeta = encodeURIComponent(JSON.stringify(normalizedMeta));
  return `<!--${AUTHOR_META_PREFIX}${encodedMeta}-->\n${bodyContent.trim()}`;
};

const normalizeSlug = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

const formatDate = (value: string | null) => {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";

  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
};

function PublishSwitch({
  checked,
  disabled,
  onToggle,
}: {
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-label="Toggle publish"
      onClick={onToggle}
      disabled={disabled}
      className={`relative w-8 h-4 rounded-full transition-colors ${
        checked ? "bg-black" : "bg-black/20"
      } disabled:opacity-50`}
    >
      <span
        className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${
          checked ? "left-4" : "left-0.5"
        }`}
      />
    </button>
  );
}

export default function AdminPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const [articles, setArticles] = useState<Article[]>([]);
  const [isFetching, setIsFetching] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeActionId, setActiveActionId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [featuredImage, setFeaturedImage] = useState("");
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorRole, setAuthorRole] = useState("");
  const [authorCredentials, setAuthorCredentials] = useState("");
  const [authorVerification, setAuthorVerification] = useState("");
  const [published, setPublished] = useState(false);
  const [editorMode, setEditorMode] = useState<"normal" | "html">("normal");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);
  const [isUploadingFeaturedImage, setIsUploadingFeaturedImage] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "published">("all");

  const [toast, setToast] = useState<ToastState>(null);
  const [deleteTarget, setDeleteTarget] = useState<Article | null>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const contentWordCount = useMemo(() => {
    const plainText = content
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const words = plainText.match(/\S+/g);
    return words ? words.length : 0;
  }, [content]);

  const excerptCharacterCount = useMemo(() => excerpt.length, [excerpt]);
  const metaDescriptionCharacterCount = useMemo(
    () => metaDescription.length,
    [metaDescription]
  );

  const dashboardStats = useMemo(() => {
    const totalArticles = articles.length;
    const publishedArticles = articles.filter((article) => article.published).length;
    const draftArticles = totalArticles - publishedArticles;
    const totalViews = articles.reduce((sum, article) => sum + Number(article.views ?? 0), 0);
    const mostViewedArticle =
      articles.length > 0
        ? articles.reduce((max, article) =>
            Number(article.views ?? 0) > Number(max.views ?? 0) ? article : max
          )
        : null;

    return {
      totalArticles,
      publishedArticles,
      draftArticles,
      totalViews,
      mostViewedArticle,
    };
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase().trim();

    return articles.filter((article) => {
      const matchesSearch =
        !normalizedSearch ||
        article.title.toLowerCase().includes(normalizedSearch) ||
        article.slug.toLowerCase().includes(normalizedSearch) ||
        (article.excerpt ?? "").toLowerCase().includes(normalizedSearch);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "published" ? article.published : !article.published);

      return matchesSearch && matchesStatus;
    });
  }, [articles, searchTerm, statusFilter]);

  const fetchArticles = useCallback(async () => {
    const { data, error } = await supabaseClient
      .from("articles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      showToast("error", error.message);
      return;
    }

    setArticles(data ?? []);
  }, []);

  useEffect(() => {
    const initialize = async () => {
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

    initialize();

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
  }, [fetchArticles, router]);

  const resetEditor = () => {
    setTitle("");
    setSlug("");
    setExcerpt("");
    setContent("");
    setFeaturedImage("");
    setMetaTitle("");
    setMetaDescription("");
    setAuthorName("");
    setAuthorRole("");
    setAuthorCredentials("");
    setAuthorVerification("");
    setPublished(false);
    setEditorMode("normal");
    setEditingId(null);
    setIsSlugManuallyEdited(false);
  };

  const findDuplicateSlug = async (normalized: string) => {
    const { data, error } = await supabaseClient
      .from("articles")
      .select("id")
      .eq("slug", normalized)
      .maybeSingle();

    if (error) {
      return { duplicateId: null, error: error.message };
    }

    if (!data || (editingId && data.id === editingId)) {
      return { duplicateId: null, error: null };
    }

    return { duplicateId: data.id, error: null };
  };

  const handleImageUpload = async (file: File) => {
    if (!user) {
      throw new Error("Authentication required for image upload.");
    }

    const ext = file.name.split(".").pop() || "png";
    const path = `articles/${user.id}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}.${ext}`;

    const { error } = await supabaseClient.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (error) {
      showToast("error", error.message);
      throw error;
    }

    const {
      data: { publicUrl },
    } = supabaseClient.storage.from(STORAGE_BUCKET).getPublicUrl(path);

    if (!publicUrl) {
      throw new Error("Could not resolve uploaded image URL.");
    }

    showToast("success", "Image uploaded.");
    return publicUrl;
  };

  const handleFeaturedImageSelect = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsUploadingFeaturedImage(true);
    try {
      const url = await handleImageUpload(file);
      setFeaturedImage(url);
    } catch {
      showToast("error", "Featured image upload failed.");
    } finally {
      setIsUploadingFeaturedImage(false);
    }
  };

  const persistArticle = async (nextPublished: boolean) => {
    if (!user) {
      showToast("error", "Authentication required.");
      router.replace("/login");
      return;
    }

    setIsSaving(true);

    const normalized = normalizeSlug(slug || title);

    if (!title.trim()) {
      showToast("error", "Title is required.");
      setIsSaving(false);
      return;
    }

    if (!normalized) {
      showToast("error", "Slug is required.");
      setIsSaving(false);
      return;
    }

    const { duplicateId, error: duplicateError } = await findDuplicateSlug(normalized);

    if (duplicateError) {
      showToast("error", duplicateError);
      setIsSaving(false);
      return;
    }

    if (duplicateId) {
      showToast("error", "An article with this slug already exists.");
      setIsSaving(false);
      return;
    }

    const contentWithAuthorMeta = buildContentWithAuthorMeta(content || "", {
      name: authorName,
      role: authorRole,
      credentials: authorCredentials,
      verification: authorVerification,
    });
    const safeHtml = sanitizeHtml(contentWithAuthorMeta);

    const basePayload = {
      title: title.trim(),
      slug: normalized,
      excerpt: excerpt.trim(),
      content: safeHtml,
      featured_image: featuredImage || null,
      meta_title: (metaTitle.trim() || title.trim()) || null,
      meta_description: (metaDescription.trim() || excerpt.trim()) || null,
      published: nextPublished,
    };

    if (editingId) {
      const payload = {
        ...basePayload,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabaseClient
        .from("articles")
        .update(payload)
        .eq("id", editingId);

      if (error) {
        showToast("error", error.message);
        setIsSaving(false);
        return;
      }

      showToast("success", "Article updated successfully.");
    } else {
      const now = new Date().toISOString();
      const payload = {
        ...basePayload,
        created_at: now,
        updated_at: now,
      };

      const { error } = await supabaseClient.from("articles").insert([payload]);

      if (error) {
        showToast("error", error.message);
        setIsSaving(false);
        return;
      }

      showToast(
        "success",
        nextPublished ? "Article published successfully." : "Draft saved successfully."
      );
    }

    resetEditor();
    await fetchArticles();
    setIsSaving(false);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    setIsSaving(true);
    setActiveActionId(deleteTarget.id);

    const { error } = await supabaseClient
      .from("articles")
      .delete()
      .eq("id", deleteTarget.id);

    if (error) {
      showToast("error", error.message);
      setIsSaving(false);
      setActiveActionId(null);
      return;
    }

    setDeleteTarget(null);
    showToast("success", "Article deleted successfully.");
    await fetchArticles();
    setIsSaving(false);
    setActiveActionId(null);
  };

  const handleTogglePublish = async (article: Article) => {
    setIsSaving(true);
    setActiveActionId(article.id);

    const { error } = await supabaseClient
      .from("articles")
      .update({ published: !article.published })
      .eq("id", article.id);

    if (error) {
      showToast("error", error.message);
      setIsSaving(false);
      setActiveActionId(null);
      return;
    }

    showToast("success", article.published ? "Article unpublished." : "Article published.");

    await fetchArticles();
    setIsSaving(false);
    setActiveActionId(null);
  };

  const startEdit = (article: Article) => {
    const parsed = parseAuthorMetaFromContent(article.content ?? "");

    setEditingId(article.id);
    setTitle(article.title);
    setSlug(article.slug);
    setExcerpt(article.excerpt ?? "");
    setContent(parsed.content);
    setFeaturedImage(article.featured_image ?? "");
    setMetaTitle(article.meta_title ?? "");
    setMetaDescription(article.meta_description ?? "");
    setAuthorName(parsed.meta.name);
    setAuthorRole(parsed.meta.role);
    setAuthorCredentials(parsed.meta.credentials);
    setAuthorVerification(parsed.meta.verification);
    setPublished(article.published);
    setIsSlugManuallyEdited(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLogout = async () => {
    setIsSaving(true);
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      showToast("error", error.message);
      setIsSaving(false);
      return;
    }

    router.replace("/login?next=/admin");
    router.refresh();
  };

  if (isAuthLoading) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <p className="text-sm text-black/70">Checking authentication...</p>
      </main>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-black/15 bg-white/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <p className="text-xs uppercase tracking-[0.18em] text-black/60">CMS Control Panel</p>

          <div className="text-right">
            <p className="text-xs uppercase tracking-[0.12em] text-black/45">Logged in as</p>
            <p className="text-sm text-black/75">{user.email}</p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isSaving}
            className="border border-black px-4 py-2 text-sm font-semibold hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Logout
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed top-4 right-4 z-50 transition-all duration-300">
          <div
            className={`min-w-[280px] max-w-sm border px-4 py-3 shadow-sm text-sm ${
              toast.type === "success"
                ? "border-black bg-black text-white"
                : "border-red-700 bg-white text-red-700"
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-[1.1fr_1fr] gap-6 items-start">
          <section className="border border-black/15 bg-white p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-black/10 pb-4">
              <h2 className="text-3xl font-semibold tracking-tight">
                {editingId ? `Editing: ${title || "Untitled"}` : "New Article"}
              </h2>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => persistArticle(false)}
                  disabled={isSaving}
                  className="border border-black px-4 py-2 text-sm font-semibold hover:bg-black hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving && !published ? "Saving..." : "Save Draft"}
                </button>

                <button
                  type="button"
                  onClick={() => persistArticle(editingId ? published : true)}
                  disabled={isSaving}
                  className="border border-black bg-black text-white px-4 py-2 text-sm font-semibold hover:bg-white hover:text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving && editingId ? "Updating..." : editingId ? "Update" : "Publish"}
                </button>

                {editingId && (
                  <button
                    type="button"
                    onClick={resetEditor}
                    disabled={isSaving}
                    className="border border-black px-4 py-2 text-sm font-semibold hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setTitle(nextTitle);
                    if (!isSlugManuallyEdited) {
                      setSlug(normalizeSlug(nextTitle));
                    }
                  }}
                  placeholder="Article title"
                  className="w-full border border-black/30 px-4 py-3 text-lg outline-none focus:border-black"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Excerpt</label>
                  <span className="text-xs text-black/60">{excerptCharacterCount} chars</span>
                </div>
                <textarea
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  rows={3}
                  placeholder="Short summary"
                  className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black resize-y"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-wide text-black/50">Slug</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setIsSlugManuallyEdited(true);
                    setSlug(normalizeSlug(e.target.value));
                  }}
                  placeholder="article-slug"
                  className="w-full border border-black/20 px-3 py-2 text-sm text-black/70 outline-none focus:border-black/40"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-2 border border-black/20 p-3">
                {featuredImage ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={featuredImage}
                      alt="Featured preview"
                      className="w-full max-w-xs h-auto border border-black/20"
                    />
                    <div className="flex items-center gap-2">
                      <label className="border border-black px-3 py-1.5 text-xs cursor-pointer hover:bg-black hover:text-white transition-colors">
                        Replace
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleFeaturedImageSelect}
                          disabled={isSaving || isUploadingFeaturedImage}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setFeaturedImage("")}
                        disabled={isSaving || isUploadingFeaturedImage}
                        className="border border-black px-3 py-1.5 text-xs hover:bg-black hover:text-white transition-colors disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="inline-flex border border-black px-3 py-1.5 text-xs cursor-pointer hover:bg-black hover:text-white transition-colors">
                    {isUploadingFeaturedImage ? "Uploading..." : "Upload"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleFeaturedImageSelect}
                      disabled={isSaving || isUploadingFeaturedImage}
                    />
                  </label>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium">Meta Title</label>
                <input
                  type="text"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  placeholder="SEO title (falls back to article title)"
                  className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-3 border border-black/20 p-3">
                <p className="text-xs uppercase tracking-wide text-black/50">
                  Author Authentication
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Author Name</label>
                    <input
                      type="text"
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="Full name"
                      className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
                      disabled={isSaving}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Role / Publication</label>
                    <input
                      type="text"
                      value={authorRole}
                      onChange={(e) => setAuthorRole(e.target.value)}
                      placeholder="Editor, Research Analyst, etc."
                      className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
                      disabled={isSaving}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Credential / Profile Link</label>
                  <input
                    type="url"
                    value={authorCredentials}
                    onChange={(e) => setAuthorCredentials(e.target.value)}
                    placeholder="https://..."
                    className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black"
                    disabled={isSaving}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Verification Note</label>
                  <textarea
                    value={authorVerification}
                    onChange={(e) => setAuthorVerification(e.target.value)}
                    rows={2}
                    placeholder="Sources reviewed, editor approval, fact-check notes..."
                    className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black resize-y"
                    disabled={isSaving}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Meta Description</label>
                  <span className="text-xs text-black/60">
                    {metaDescriptionCharacterCount} chars
                  </span>
                </div>
                <textarea
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  rows={3}
                  placeholder="SEO description (falls back to excerpt)"
                  className="w-full border border-black/30 px-3 py-2 outline-none focus:border-black resize-y"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-medium">Content</label>
                    <div className="inline-flex border border-black/20">
                      <button
                        type="button"
                        onClick={() => setEditorMode("normal")}
                        disabled={isSaving}
                        className={`px-2.5 py-1 text-xs transition-colors ${
                          editorMode === "normal"
                            ? "bg-black text-white"
                            : "text-black/70 hover:bg-black/5"
                        }`}
                      >
                        Normal
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorMode("html")}
                        disabled={isSaving}
                        className={`px-2.5 py-1 text-xs transition-colors ${
                          editorMode === "html"
                            ? "bg-black text-white"
                            : "text-black/70 hover:bg-black/5"
                        }`}
                      >
                        HTML
                      </button>
                    </div>
                  </div>
                  <span className="text-xs text-black/60">{contentWordCount} words</span>
                </div>

                {editorMode === "normal" ? (
                  <RichTextEditor
                    value={content}
                    onChange={setContent}
                    onImageUpload={handleImageUpload}
                    disabled={isSaving}
                  />
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs uppercase tracking-wide text-black/50">
                        HTML Input
                      </label>
                      <textarea
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        rows={14}
                        placeholder="<h2>Heading</h2><p>Write your content...</p>"
                        className="w-full border border-black/30 px-3 py-2 text-sm font-mono outline-none focus:border-black resize-y"
                        disabled={isSaving}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs uppercase tracking-wide text-black/50">
                        Live Preview
                      </label>
                      <div className="min-h-[336px] border border-black/20 px-4 py-3 text-sm leading-7 text-black/90 [&_h1]:mt-6 [&_h1]:mb-3 [&_h1]:text-3xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mt-5 [&_h3]:mb-2 [&_h3]:text-xl [&_h3]:font-semibold [&_p]:my-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:border-black/30 [&_blockquote]:bg-black/[0.02] [&_blockquote]:px-3 [&_blockquote]:py-2 [&_img]:my-4 [&_img]:h-auto [&_img]:max-w-full">
                        <div
                          dangerouslySetInnerHTML={{
                            __html: sanitizeHtml(content || "<p></p>"),
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="border border-black/15 bg-white p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pb-4 border-b border-black/10">
              <div className="border border-black/15 p-3">
                <p className="text-xs text-black/60">Total Articles</p>
                <p className="text-xl font-semibold">{dashboardStats.totalArticles}</p>
              </div>
              <div className="border border-black/15 p-3">
                <p className="text-xs text-black/60">Published</p>
                <p className="text-xl font-semibold">{dashboardStats.publishedArticles}</p>
              </div>
              <div className="border border-black/15 p-3">
                <p className="text-xs text-black/60">Drafts</p>
                <p className="text-xl font-semibold">{dashboardStats.draftArticles}</p>
              </div>
              <div className="border border-black/15 p-3">
                <p className="text-xs text-black/60">Total Views</p>
                <p className="text-xl font-semibold">{dashboardStats.totalViews}</p>
              </div>
              <div className="border border-black/15 p-3">
                <p className="text-xs text-black/60">Most Viewed</p>
                <p className="text-sm font-semibold truncate">
                  {dashboardStats.mostViewedArticle?.title || "N/A"}
                </p>
                <p className="text-xs text-black/60">
                  {dashboardStats.mostViewedArticle
                    ? `${Number(dashboardStats.mostViewedArticle.views ?? 0)} views`
                    : "0 views"}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 pb-3 border-b border-black/10">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold">Articles</h2>
                {isFetching && <span className="text-xs text-black/60">Loading...</span>}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by title, slug, excerpt..."
                  className="w-full sm:flex-1 border border-black/30 px-3 py-2 text-sm outline-none focus:border-black"
                />

                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | "draft" | "published")
                  }
                  className="border border-black/30 px-3 py-2 text-sm outline-none focus:border-black bg-white"
                >
                  <option value="all">All status</option>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/20 text-xs uppercase tracking-wide text-black/70">
                    <th className="py-3 pr-3">Title</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3 pr-3">Views</th>
                    <th className="py-3 pr-3">Created</th>
                    <th className="py-3 pr-3">Updated</th>
                    <th className="py-3">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {isFetching ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-sm text-black/60">
                        Fetching articles...
                      </td>
                    </tr>
                  ) : filteredArticles.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10">
                        <div className="border border-dashed border-black/25 p-6 text-center text-sm text-black/60 flex flex-col items-center gap-3">
                          <div className="w-12 h-12 rounded-full border border-black/20 flex items-center justify-center text-lg">
                            🗂
                          </div>
                          <p>No matching articles found.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredArticles.map((article) => (
                      <tr
                        key={article.id}
                        className="border-b border-black/10 text-sm hover:bg-black/[0.04] transition-colors"
                      >
                        <td className="py-3 pr-3 align-top">
                          <a
                            href={`/articles/${article.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium hover:underline underline-offset-2"
                          >
                            {article.title}
                          </a>
                          <p className="text-xs text-black/60 mt-0.5">/{article.slug}</p>
                        </td>
                        <td className="py-3 pr-3 align-top">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${
                              article.published
                                ? "border-green-700 text-green-700"
                                : "border-black/30 text-black/60"
                            }`}
                          >
                            {article.published ? "Published" : "Draft"}
                          </span>
                        </td>
                        <td className="py-3 pr-3 align-top text-black/70 text-xs">
                          {Number(article.views ?? 0)}
                        </td>
                        <td className="py-3 pr-3 align-top text-black/70 text-xs">
                          {formatDate(article.created_at)}
                        </td>
                        <td className="py-3 pr-3 align-top text-black/70 text-xs">
                          {formatDate(article.updated_at)}
                        </td>
                        <td className="py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(article)}
                              disabled={isSaving}
                              className="border border-black bg-black text-white px-2.5 py-1 text-xs hover:bg-white hover:text-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(article)}
                              disabled={isSaving}
                              className="border border-red-700 text-red-700 px-2.5 py-1 text-xs hover:bg-red-700 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {isSaving && activeActionId === article.id ? "Working..." : "Delete"}
                            </button>

                            <label className="inline-flex items-center gap-1.5 text-xs border border-black/20 px-2 py-1">
                              <span className="text-black/60">Pub</span>
                              <PublishSwitch
                                checked={article.published}
                                disabled={isSaving}
                                onToggle={() => handleTogglePublish(article)}
                              />
                            </label>

                            <a
                              href={`/articles/${article.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs underline underline-offset-2 text-black/80 hover:text-black"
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
        </div>
      </main>

      {deleteTarget && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md border border-black bg-white p-5 space-y-4">
            <h3 className="text-lg font-semibold">Delete Article</h3>
            <p className="text-sm text-black/75">
              Are you sure you want to delete <span className="font-semibold">{deleteTarget.title}</span>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isSaving}
                className="border border-black px-3 py-2 text-sm hover:bg-black hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isSaving}
                className="border border-red-700 text-red-700 px-3 py-2 text-sm hover:bg-red-700 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSaving ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
