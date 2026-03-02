import { supabase } from "../../../lib/supabase";

const sanitizeHtml = (html: string) =>
  html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/\son\w+='[^']*'/gi, "")
    .replace(/javascript:/gi, "");

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const normalizedSlug = rawSlug.toLowerCase().trim();

  const { data: article } = await supabase
    .from("articles")
    .select("*")
    .eq("slug", normalizedSlug)
    .maybeSingle();

  const { data: fallbackArticle } = article
    ? { data: null }
    : await supabase
        .from("articles")
        .select("*")
        .ilike("slug", normalizedSlug)
        .maybeSingle();

  const matchedArticle = article ?? fallbackArticle;

  if (!matchedArticle) {
    return (
      <main className="max-w-[900px] mx-auto px-6 py-16">
        <h1 className="text-3xl font-serif font-bold">Article not found</h1>
      </main>
    );
  }

  return (
    <main className="max-w-[900px] mx-auto px-6 py-16">
      <h1 className="text-4xl font-serif font-bold mb-6">
        {matchedArticle.title}
      </h1>

      <p className="mb-6">{matchedArticle.excerpt}</p>

      <div
        className="prose prose-neutral max-w-none whitespace-normal [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_li]:my-1"
        dangerouslySetInnerHTML={{
          __html: sanitizeHtml(matchedArticle.content || ""),
        }}
      />
    </main>
  );
}
