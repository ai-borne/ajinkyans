import { notFound } from "next/navigation";
import { PhotoManage } from "@/components/photo-manage";
import { PhotoDetailsList } from "@/components/photo-details-list";
import { PhotoFrame } from "@/components/photo-frame";
import { PhotoPageActions } from "@/components/photo-page-actions";
import { PhotoPageTop } from "@/components/photo-page-top";
import { PhotoReviewNote } from "@/components/photo-review-note";
import { copy } from "@/content/copy";
import { canDeletePhoto } from "@/lib/photo-access";
import { loadPhoto } from "@/lib/photo-page";
import { requireVouched } from "@/lib/viewer";
import { photoPageRows } from "@/view-models/photo-details";
import { photoAlt } from "@/view-models/photograph-caption";
import { SectionTitle } from "@/components/ui/section-title";

export const metadata = { title: copy.meta.photo, robots: { index: false, follow: false } };

// The page has one details section, so its heading's id is fixed.
const DETAILS_HEADING = "photo-details-heading";

// A photograph's own page: the picture with the same Like, Share and Report row as the viewer, the same details the viewer's
// sheet shows, and the same tag and remove controls.
export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireVouched();
  const photo = await loadPhoto(id);
  if (!photo) notFound();
  const held = photo.held === true;
  return (
    <main className="grid gap-6">
      <PhotoPageTop />
      <PhotoReviewNote held={held} />
      <PhotoFrame id={photo.id} width={photo.width} height={photo.height} updatedAt={photo.updated_at} alt={photoAlt(photo)} />
      <PhotoPageActions
        photoId={photo.id}
        updatedAt={photo.updated_at ?? null}
        role={viewer.profile!.role}
        held={held}
        memberId={viewer.profile!.id}
        uploader={{ id: photo.uploader_id, name: photo.uploader_username }}
        likes={{ count: photo.like_count ?? null, liked: photo.liked_by_me === true }}
      />
      <section aria-labelledby={DETAILS_HEADING} className="grid gap-grid-2">
        <SectionTitle id={DETAILS_HEADING}>{copy.photo.details}</SectionTitle>
        <PhotoDetailsList rows={photoPageRows(photo)} />
      </section>
      <div className="grid gap-grid-2">
        <PhotoManage photoId={photo.id} tagged={photo.tagged_usernames} canRemove={canDeletePhoto(viewer.profile!.role)} />
      </div>
    </main>
  );
}
