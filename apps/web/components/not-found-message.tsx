import Link from "next/link";
import { copy } from "@/content/copy";
import { PageTitle } from "./ui/page-title";

// The words of a not-found page, without a header or a footer: whoever draws it has those already, or adds them.
export function NotFoundMessage() {
  return (
    <main className="grid justify-items-start gap-3">
      <PageTitle>{copy.notFound}</PageTitle>
      <Link href="/" className="touch-target text-accent">
        {copy.returnHome}
      </Link>
    </main>
  );
}
