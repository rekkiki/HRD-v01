import { supabase } from "../../../lib/supabase";

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const normalizedSlug = rawSlug.toLowerCase().trim();

  console.log("ArticlePage params.slug:", rawSlug);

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

  console.log("ArticlePage returned article:", matchedArticle);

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

      <div className="whitespace-pre-wrap">
        {matchedArticle.content}
      </div>
    </main>
  );
}
