import { redirect } from "next/navigation";
import { copy } from "@/content/copy";
import { waitingPath } from "@/lib/member-route";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: copy.nav.waiting, robots: { index: false, follow: false } };

export default async function WaitingPage() {
  const viewer = await getViewer();
  const elsewhere = waitingPath(viewer);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid max-w-xl gap-4">
      <h1 className="text-4xl text-maroon-950">{copy.waiting.title}</h1>
      <p>{copy.waiting.body(viewer.profile!.school_number)}</p>
    </main>
  );
}
