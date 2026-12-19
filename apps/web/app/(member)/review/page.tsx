import { redirect } from "next/navigation";
import { ReviewList } from "@/components/review-list";
import { copy } from "@/content/copy";
import { reviewPath } from "@/lib/member-route";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.review.title, robots: { index: false, follow: false } };

export default async function ReviewPage() {
  const viewer = await requireVouched();
  const elsewhere = reviewPath(viewer.profile!.role, viewer.captainReview);
  if (elsewhere) redirect(elsewhere);
  return (
    <main className="grid gap-4">
      <h1 className="text-4xl text-heading">{copy.review.title}</h1>
      <p className="max-w-xl text-text-muted">{copy.review.lede(viewer.captainReview)}</p>
      <ReviewList />
    </main>
  );
}
