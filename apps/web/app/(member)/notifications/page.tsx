import { NotificationList } from "@/components/notification-list";
import { copy } from "@/content/copy";
import { requireVouched } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";

export const metadata = { title: copy.notices.title, robots: { index: false, follow: false } };

export default async function NotificationsPage() {
  const viewer = await requireVouched();
  return (
    <main className="grid gap-4">
      <PageTitle>{copy.notices.title}</PageTitle>
      <NotificationList userId={viewer.userId!} />
    </main>
  );
}
