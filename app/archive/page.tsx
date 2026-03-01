export default function Archive() {
  return (
    <main className="max-w-[900px] mx-auto px-6 py-16">
      <h1 className="text-4xl font-serif font-bold mb-10">Archive</h1>

      <div className="space-y-8">
        <article className="border-b pb-6">
          <h2 className="text-xl font-semibold">
            Can You Survive Jumping in a Falling Elevator?
          </h2>
          <p className="mt-2">
            An analysis of relative velocity, gravity, and impact forces.
          </p>
        </article>

        <article className="border-b pb-6">
          <h2 className="text-xl font-semibold">
            Does a Mosquito Have Its Own Blood?
          </h2>
          <p className="mt-2">
            Exploring insect circulatory systems and hemolymph.
          </p>
        </article>

        <article>
          <h2 className="text-xl font-semibold">
            Can You Outrun Rain?
          </h2>
          <p className="mt-2">
            A physics breakdown of horizontal motion and rainfall density.
          </p>
        </article>
      </div>
    </main>
  );
}