import type { Metadata } from "next";
import { supabase } from "../../../lib/supabase";
import LocalDateTime from "./LocalDateTime";

type Article = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string | null;
  featured_image: string | null;
  meta_title: string | null;
  meta_description: string | null;
  views: number | null;
  created_at: string | null;
  updated_at: string | null;
};

type AuthorMeta = {
  name: string;
  role: string;
  credentials: string;
  verification: string;
};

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

  return {
    meta,
    content: rawContent.replace(match[0], "").trim(),
  };
};

const getArticleBySlug = async (slug: string) => {
  const normalizedSlug = slug.toLowerCase().trim();

  const { data: exactArticle } = await supabase
    .from("articles")
    .select("*")
    .eq("slug", normalizedSlug)
    .maybeSingle();

  if (exactArticle) return exactArticle as Article;

  const { data: fallbackArticle } = await supabase
    .from("articles")
    .select("*")
    .ilike("slug", normalizedSlug)
    .maybeSingle();

  return (fallbackArticle as Article | null) ?? null;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);

  if (!article) {
    return {
      title: "Article not found",
      description: "This article could not be found.",
    };
  }

  const title = article.meta_title || article.title;
  const description = article.meta_description || article.excerpt || "";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
      images: article.featured_image ? [article.featured_image] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: article.featured_image ? [article.featured_image] : undefined,
    },
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);

  if (!article) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-16 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">Article not found</h1>
      </main>
    );
  }

  const currentViews = Number(article.views ?? 0);
  const nextViews = currentViews + 1;
  const parsed = parseAuthorMetaFromContent(article.content || "");

  await supabase
    .from("articles")
    .update({ views: nextViews })
    .eq("id", article.id);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="space-y-8 sm:space-y-10">
        {article.featured_image && (
          <div className="overflow-hidden border border-black/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={article.featured_image}
              alt={article.title}
              className="h-[260px] w-full object-cover sm:h-[360px] lg:h-[420px]"
            />
          </div>
        )}

        <header className="mx-auto w-full max-w-[700px] space-y-5">
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-black sm:text-5xl">
            {article.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-black/60 sm:text-sm">
            <span>
              Published: <LocalDateTime value={article.created_at} />
            </span>
            <span aria-hidden="true">•</span>
            <span>
              Updated: <LocalDateTime value={article.updated_at} />
            </span>
            <span aria-hidden="true">•</span>
            <span>{nextViews} views</span>
          </div>

          {article.excerpt && (
            <p className="text-base leading-relaxed text-black/80 sm:text-lg">
              {article.excerpt}
            </p>
          )}

          {(parsed.meta.name ||
            parsed.meta.role ||
            parsed.meta.credentials ||
            parsed.meta.verification) && (
            <div className="space-y-1 border-t border-black/10 pt-4 text-sm text-black/70">
              {(parsed.meta.name || parsed.meta.role) && (
                <p>
                  By{" "}
                  <span className="font-medium text-black">
                    {parsed.meta.name || "Staff"}
                  </span>
                  {parsed.meta.role ? ` · ${parsed.meta.role}` : ""}
                </p>
              )}

              {parsed.meta.credentials && (
                <p>
                  Credentials:{" "}
                  <a
                    href={parsed.meta.credentials}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-black"
                  >
                    {parsed.meta.credentials}
                  </a>
                </p>
              )}

              {parsed.meta.verification && <p>{parsed.meta.verification}</p>}
            </div>
          )}
        </header>

        <div className="mx-auto w-full max-w-[700px] border-t border-black/10" />

        <article
          className="mx-auto w-full max-w-[700px] text-[17px] leading-8 text-black/90 [&_h1]:mt-12 [&_h1]:mb-5 [&_h1]:text-4xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h1]:tracking-tight [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:text-3xl [&_h2]:font-semibold [&_h2]:leading-tight [&_h2]:tracking-tight [&_h3]:mt-8 [&_h3]:mb-3 [&_h3]:text-2xl [&_h3]:font-semibold [&_h3]:leading-snug [&_p]:my-5 [&_p]:leading-8 [&_ul]:my-5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-5 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-2 [&_blockquote]:my-8 [&_blockquote]:border-l-2 [&_blockquote]:border-black/20 [&_blockquote]:bg-black/[0.02] [&_blockquote]:px-5 [&_blockquote]:py-3 [&_blockquote]:italic [&_img]:my-8 [&_img]:w-full [&_img]:h-auto [&_img]:rounded-sm [&_img]:border [&_img]:border-black/10"
          dangerouslySetInnerHTML={{
            __html: sanitizeHtml(parsed.content || ""),
          }}
        />
      </div>
    </main>
  );
}
