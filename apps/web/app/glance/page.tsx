import { cookies } from "next/headers";
import { GlanceGallery } from "@/components/glance-gallery";
import { copy } from "@/content/copy";
import { glanceClosedCopy } from "@/lib/glance-closed";
import { GLANCE_COOKIE } from "@/lib/family-cookie";
import { familyService } from "@/lib/family-service";
import { matchingGlanceHash } from "@/lib/glance-store";

export const dynamic = "force-dynamic";

export const metadata = { title: copy.glance.title, robots: { index: false, follow: false } };

export default async function GlancePage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const params = await searchParams;
  const service = familyService();
  const cookie = (await cookies()).get(GLANCE_COOKIE)?.value ?? null;
  const open = service ? await matchingGlanceHash(service, cookie) : null;
  if (!open) {
    return <p>{glanceClosedCopy({ hasCookie: cookie != null, notice: params.notice ?? null })}</p>;
  }
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-heading">{copy.glance.title}</h1>
      <p className="max-w-xl text-base text-text-muted">{copy.glance.keep}</p>
      <GlanceGallery />
    </main>
  );
}
