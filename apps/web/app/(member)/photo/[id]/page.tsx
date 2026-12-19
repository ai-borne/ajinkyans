import Link from "next/link";
import { notFound } from "next/navigation";
import { isHeldStatus } from "@ajinkyans/core";
import { PhotoManage } from "@/components/photo-manage";
import { PhotoDetailsList } from "@/components/photo-details-list";
import { PhotoFrame } from "@/components/photo-frame";
import { PhotoPageActions } from "@/components/photo-page-actions";
import { PhotoReviewNote } from "@/components/photo-review-note";
import { copy } from "@/content/copy";
import { loadPhoto } from "@/lib/photo-page";
import { requireVouched } from "@/lib/viewer";
import { photoPageRows } from "@/view-models/photo-details";
import { photoAlt } from "@/view-models/photograph-caption";

export const metadata = { title: copy.meta.photo, robots: { index: false, follow: false } };

// The page has one details section, so its heading's id is fixed.
const DETAILS_HEADING = "photo-details-heading";

// A photograph's own page: the picture with the same Like, Share and Report row as the viewer, the same details the viewer's
// sheet shows, and the same tag and remove controls.
export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireVouched();
  const detail = await loadPhoto(id, viewer.profile!.role);
  if (!detail) notFound();
  const { photo, uploaderName, taggedNames, canDelete } = detail;
  const held = isHeldStatus(photo.moderation_status) === true;
  return (
    <main className="grid gap-6">
      <Link href="/archive" className="text-base text-accent">
        {copy.photo.back}
      </Link>
      <PhotoReviewNote held={held} />
      <PhotoFrame id={photo.id} width={photo.width} height={photo.height} updatedAt={photo.updated_at} alt={photoAlt(photo)} />
      <PhotoPageActions
        photoId={photo.id}
        role={viewer.profile!.role}
        held={held}
        memberId={viewer.profile!.id}
        uploader={{ id: photo.uploader_id, name: uploaderName }}
      />
      <section aria-labelledby={DETAILS_HEADING} className="grid gap-grid-2">
        <h2 id={DETAILS_HEADING} className="text-2xl text-heading">
          {copy.photo.details}
        </h2>
        <PhotoDetailsList rows={photoPageRows(photo, uploaderName, taggedNames)} />
      </section>
      <div className="grid gap-grid-2">
        <PhotoManage photoId={photo.id} canRemove={canDelete} />
      </div>
    </main>
  );
}
