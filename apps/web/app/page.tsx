import Link from "next/link";
import { copy } from "@/content/copy";
import { Card } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="grid gap-10">
      <section className="max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-[0.16em] text-gold-500">{copy.home.eyebrow}</p>
        <h1 className="mt-3 text-4xl leading-tight text-maroon-950 sm:text-5xl">{copy.home.title}</h1>
        <p className="mt-4 text-lg leading-8 text-ink-900/80">{copy.home.lede}</p>
        <Link
          href="/login"
          className="mt-6 inline-flex h-10 items-center rounded-md bg-maroon-800 px-4 text-sm font-medium text-cream-50"
        >
          {copy.home.signIn}
        </Link>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        {copy.home.points.map((point) => (
          <Card key={point.title} className="p-5">
            <h2 className="text-xl">{point.title}</h2>
            <p className="mt-2 text-sm leading-6 text-ink-900/70">{point.body}</p>
          </Card>
        ))}
      </section>
    </main>
  );
}
