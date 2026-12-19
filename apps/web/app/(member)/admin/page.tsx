import { redirect } from "next/navigation";
import { AdminPanel } from "@/components/admin-panel";
import { copy } from "@/content/copy";
import { adminPath } from "@/lib/member-route";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.admin.title, robots: { index: false, follow: false } };

export default async function AdminPage() {
  const viewer = await requireVouched();
  const elsewhere = adminPath(viewer.profile!.role);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-heading">{copy.admin.title}</h1>
      <p className="max-w-xl text-text-muted">{copy.admin.lede}</p>
      <AdminPanel />
    </main>
  );
}
