import Link from "next/link";
import { SHARE_LINK_HOURS, fetchShareHeader } from "@ajinkyans/core";
import { SharedGallery } from "@/components/shared-gallery";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { readShareCookie } from "@/lib/family-cookie-server";
import { familyService } from "@/lib/family-service";
import { sharedClosedCopy, sharedHeader } from "@/lib/shared-header";

export const dynamic = "force-dynamic";

export const metadata = { title: copy.shared.title, robots: { index: false, follow: false } };

function JoinLine() {
  return (
    <p className="text-base text-text">
      {copy.shared.joinAsk}{" "}
      <Link className="inline-flex min-h-touch items-center text-action" href="/">
        {copy.shared.join}
      </Link>
    </p>
  );
}

// A batch family link, as a family member sees it: what is shared and who shared it, the photographs, and the Join line
// at the end. The cookie holds only the link's hash; the database's one rule says whether the link is still live.
export default async function SharedPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams;
  const cookie = await readShareCookie();
  const service = familyService();
  const found = service && cookie ? await fetchShareHeader(service, cookie) : null;
  if (!found?.ok) {
    return (
      <main className="grid gap-6">
        <p className="text-base text-text">
          {sharedClosedCopy({ hasCookie: cookie != null, notice: notice ?? null, hours: SHARE_LINK_HOURS, limited: apiErrors.familyLinkLimited })}
        </p>
        <JoinLine />
      </main>
    );
  }
  const words = sharedHeader(found.header);
  return (
    <main className="grid gap-6">
      <header className="grid gap-grid-1">
        <h1 className="text-4xl text-heading">{words.title}</h1>
        <p className="text-base text-text-muted">{words.byline}</p>
      </header>
      <SharedGallery />
      <JoinLine />
    </main>
  );
}
