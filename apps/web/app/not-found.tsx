import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { PublicHeader } from "@/components/public-header";
import { copy } from "@/content/copy";

// Drawn on the server for everyone. It does not look anyone up, so a missing page costs no sign-in check, and it
// loads no member code.
export default function NotFound() {
  return (
    <PageShell header={<PublicHeader />}>
      <main className="grid gap-3">
        <h1 className="text-4xl text-maroon-950">{copy.notFound}</h1>
        <Link href="/" className="text-maroon-800">
          {copy.returnHome}
        </Link>
      </main>
    </PageShell>
  );
}
