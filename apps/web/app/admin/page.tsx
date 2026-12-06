import { redirect } from "next/navigation";
import { AdminPanel } from "@/components/admin-panel";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: "Captains", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const viewer = await requireVouched();
  if (viewer.profile!.role !== "admin") redirect("/archive");
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Batch captains</h1>
      <p className="max-w-xl text-ink-900/80">One captain for each pass-out year. They can remove photographs from that batch.</p>
      <AdminPanel />
    </main>
  );
}
