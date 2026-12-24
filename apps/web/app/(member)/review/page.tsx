import { redirect } from "next/navigation";
import { ReviewList } from "@/components/review-list";
import { copy } from "@/content/copy";
import { reviewPath } from "@/lib/member-route";
import { requireVouched } from "@/lib/viewer";
import { PageTitle } from "@/components/ui/page-title";

export const metadata = { title: copy.review.title, robots: { index: false, follow: false } };

export default async function ReviewPage() {
  const viewer = await requireVouched();
  const elsewhere = reviewPath(viewer.profile!.role);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid gap-4">
      <PageTitle>{copy.review.title}</PageTitle>
      <p className="max-w-reading text-text-muted">{copy.review.lede}</p>
      <ReviewList />
    </main>
  );
}
