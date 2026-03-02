import { supabase } from "../lib/supabase";

export default async function Home() {
  const { data: articles } = await supabase
    .from("articles")
    .select("*")
    .eq("published", true)
    .order("created_at", { ascending: false });

  return (
    <main className="max-w-[900px] mx-auto px-6 py-16">
      <h1 className="text-5xl font-serif font-bold mb-4">
        Hood Research Department
      </h1>

      <p className="text-lg mb-12">
        Where hood logic meets real science.
      </p>

      <section>
        <h2 className="text-2xl font-semibold border-b pb-2 mb-6">
          Latest Articles
        </h2>

        <div className="space-y-8">
          {articles?.map((article) => (
            <article key={article.id} className="border-b pb-6">
              <h3 className="text-xl font-semibold">
                {article.title}
              </h3>

              <p className="mt-2">
                {article.excerpt}
              </p>

              <a
                href={`/articles/${article.slug}`}
                className="underline mt-2 inline-block"
              >
                Read More
              </a>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
