import { NotificationList } from "@/components/notification-list";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: "Notices", robots: { index: false, follow: false } };

export default async function NotificationsPage() {
  const viewer = await requireVouched();
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-maroon-950">Notices</h1>
      <NotificationList userId={viewer.userId!} />
    </main>
  );
}
