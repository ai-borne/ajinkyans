import Link from "next/link";
import { notFound } from "next/navigation";
import { OCCASIONS, PHOTO_HOUSES, isHeldStatus, labelFor } from "@ajinkyans/core";
import { DeletePhotoButton, TagForm } from "@/components/photo-actions";
import { PhotoFrame } from "@/components/photo-frame";
import { PhotoReviewNote } from "@/components/photo-review-note";
import { copy } from "@/content/copy";
import { loadPhoto } from "@/lib/photo-page";
import { captainReviewOn } from "@/lib/env";
import { requireVouched } from "@/lib/viewer";

export const metadata = { title: copy.meta.photo, robots: { index: false, follow: false } };

export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireVouched();
  const detail = await loadPhoto(id, { id: viewer.profile!.id, role: viewer.profile!.role });
  if (!detail) notFound();
  const { photo, uploader, tags, canDelete } = detail;
  const year = photo.capture_year == null ? copy.photo.missingYear : String(photo.capture_year);
  return (
    <main className="grid gap-6">
      <Link href="/archive" className="text-base text-maroon-800">
        {copy.photo.back}
      </Link>
      <PhotoReviewNote held={isHeldStatus(photo.moderation_status) === true} captainReview={captainReviewOn()} />
      <PhotoFrame id={photo.id} width={photo.width} height={photo.height} updatedAt={photo.updated_at} alt={copy.archive.alt(year)} />
      <div className="grid gap-1 text-base">
        <p>{copy.photo.uploadedBy(uploader?.username ?? copy.photo.anonymous, uploader?.school_number ?? "")}</p>
        <p>{copy.photo.capture(year)}</p>
        <p>{copy.photo.batch(photo.batch_year == null ? copy.untagged : String(photo.batch_year))}</p>
        <p>{copy.photo.house(labelFor(PHOTO_HOUSES, photo.house) || copy.untagged)}</p>
        <p>{copy.photo.occasion(labelFor(OCCASIONS, photo.occasion) || copy.untagged, photo.occasion_note)}</p>
        <p>{copy.photo.tags(tags.map((tag) => tag.school_number).join(", ") || copy.photo.noTags)}</p>
      </div>
      <TagForm photoId={photo.id} />
      {canDelete ? <DeletePhotoButton photoId={photo.id} /> : null}
    </main>
  );
}
