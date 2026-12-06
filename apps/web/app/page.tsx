import Link from "next/link";
import { Card } from "@/components/ui/card";

const points = [
  {
    title: "Peer vouch",
    body: "A new member waits until one verified Ajinkyan confirms their school number.",
  },
  {
    title: "Batch years",
    body: "Every pass-out year has a stable address, ready for a reunion.",
  },
  {
    title: "Private photographs",
    body: "Pictures are stripped of location data and are not offered to search engines.",
  },
];

export default function HomePage() {
  return (
    <main className="grid gap-10">
      <section className="max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-[0.16em] text-gold-500">Sainik School Satara alumni</p>
        <h1 className="mt-3 text-4xl leading-tight text-maroon-950 sm:text-5xl">The archive of Ajinkyans</h1>
        <p className="mt-4 text-lg leading-8 text-ink-900/80">
          A school-number index of photographs from the houses, parades, and batches of Sainik School Satara.
          Browsing and uploading stay free. Outsiders stay out until one verified alumnus recognises your school number.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-flex h-10 items-center rounded-md bg-maroon-800 px-4 text-sm font-medium text-cream-50"
        >
          Sign in with Google
        </Link>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        {points.map((point) => (
          <Card key={point.title} className="p-5">
            <h2 className="text-xl">{point.title}</h2>
            <p className="mt-2 text-sm leading-6 text-ink-900/70">{point.body}</p>
          </Card>
        ))}
      </section>
    </main>
  );
}
