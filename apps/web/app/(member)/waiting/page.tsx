import { redirect } from "next/navigation";
import { copy } from "@/content/copy";
import { waitingPath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";

export const metadata = { title: copy.nav.waiting, robots: { index: false, follow: false } };

export default async function WaitingPage() {
  const viewer = await getViewer();
  const elsewhere = waitingPath(viewer);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid max-w-reading gap-4">
      <PageTitle>{copy.waiting.title}</PageTitle>
      <p>{copy.waiting.body(viewer.profile!.school_number)}</p>
    </main>
  );
}
