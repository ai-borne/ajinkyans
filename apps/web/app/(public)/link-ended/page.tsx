import Link from "next/link";
import { copy } from "@/content/copy";
import { PageTitle } from "@/components/ui/page-title";

export const metadata = { title: copy.retired.title, robots: { index: false, follow: false } };

// Where every retired link ends up (lib/retired-links.ts).
export default function LinkEndedPage() {
  return (
    <main className="grid gap-6">
      <PageTitle>{copy.retired.title}</PageTitle>
      <p className="max-w-reading text-base text-text">{copy.retired.body}</p>
      <Link className="touch-target text-action" href="/">
        {copy.retired.home}
      </Link>
    </main>
  );
}
