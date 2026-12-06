import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Waiting", robots: { index: false, follow: false } };

export default async function WaitingPage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/login");
  if (!viewer.profile) redirect("/onboarding");
  if (viewer.profile.status === "vouched") redirect("/archive");
  return (
    <main className="grid max-w-xl gap-4">
      <h1 className="text-4xl text-maroon-950">Waiting for a vouch</h1>
      <p>
        School No. {viewer.profile.school_number} is not in the archive yet. One verified Ajinkyan has to confirm they
        know you. Until then the photographs stay closed.
      </p>
    </main>
  );
}
