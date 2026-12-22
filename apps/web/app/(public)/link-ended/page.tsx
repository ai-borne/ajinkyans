import Link from "next/link";
import { copy } from "@/content/copy";

export const metadata = { title: copy.retired.title, robots: { index: false, follow: false } };

// Where every retired link ends up (lib/retired-links.ts).
export default function LinkEndedPage() {
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-heading">{copy.retired.title}</h1>
      <p className="max-w-xl text-base text-text">{copy.retired.body}</p>
      <Link className="inline-flex min-h-touch items-center text-action" href="/">
        {copy.retired.home}
      </Link>
    </main>
  );
}
