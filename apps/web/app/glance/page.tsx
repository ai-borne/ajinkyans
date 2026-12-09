import { cookies } from "next/headers";
import { GlanceGallery } from "@/components/glance-gallery";
import { copy } from "@/content/copy";
import { GLANCE_COOKIE } from "@/lib/glance-cookie";
import { glanceService, matchingGlanceHash } from "@/lib/glance-store";

export const dynamic = "force-dynamic";

export const metadata = { title: copy.glance.title, robots: { index: false, follow: false } };

export default async function GlancePage() {
  const service = glanceService();
  const cookie = (await cookies()).get(GLANCE_COOKIE)?.value ?? null;
  const open = service ? await matchingGlanceHash(service, cookie) : null;
  if (!open) return <p>{copy.glance.missing}</p>;
  return (
    <main className="grid gap-6">
      <h1 className="text-4xl text-maroon-950">{copy.glance.title}</h1>
      <GlanceGallery />
    </main>
  );
}
