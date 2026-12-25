import { Fragment, type ReactNode } from "react";
import { copy } from "@/content/copy";
import { photoActionItems, type PhotoActionId } from "@/view-models/photo-action-items";
import type { LikesModel } from "@/view-models/use-likes";
import type { ActionTone } from "./action-tone";
import { LikeButton } from "./like-button";
import { ReportButton } from "./report-button";
import { ShareButton } from "./share-button";

// The one action row under a photograph, in the viewer, on its own page and in the list of whole photographs: Like (with its
// count), Share and, on its own page, Report, each with room for a finger. In the list it steps out by its buttons' own padding, so
// the heart stands under the words. In the viewer its buttons stand in the viewer's own row, beside Details. A held photograph shows no
// row; the family view never draws one. Which items show is decided in view-models/photo-action-items.ts.
const rowClass: Record<ActionTone, string> = {
  page: "flex flex-wrap items-center gap-grid-2",
  card: "flex flex-wrap items-center flush-buttons gap-grid-1",
  viewer: "contents",
};

export function PhotoActions({
  photoId,
  updatedAt,
  role,
  held,
  likes,
  memberId,
  uploader,
  leaveTo,
  tone = "page",
}: {
  photoId: string;
  // When its files last changed, so Share sends the copy this member is already looking at.
  updatedAt: string | null;
  // The member's role, for the Share sheet. The server checks again whatever is shared.
  role: string;
  held: boolean;
  likes: LikesModel;
  // Who is looking, and who posted the photograph: a member never reports their own. The database refuses it too.
  memberId: string;
  uploader: { id: string; name: string | null };
  // Where to go once the uploader is blocked, when this page can no longer show their photograph.
  leaveTo?: string;
  tone?: ActionTone;
}) {
  const items = photoActionItems({ held, own: uploader.id === memberId, reportElsewhere: tone !== "page" });
  if (items.length === 0) return null;
  const like = likes.viewOf(photoId);
  const draw: Record<PhotoActionId, () => ReactNode> = {
    like: () => <LikeButton liked={like.liked} count={like.count} tone={tone} onToggle={() => void likes.toggle(photoId)} />,
    share: () => <ShareButton context={{ kind: "photo", photoId, updatedAt }} role={role} tone={tone} />,
    report: () => <ReportButton photoId={photoId} uploader={uploader} tone={tone} leaveTo={leaveTo} />,
  };
  return (
    <div role="group" aria-label={copy.likes.actions} className={rowClass[tone]}>
      {items.map((item) => (
        <Fragment key={item}>{draw[item]()}</Fragment>
      ))}
    </div>
  );
}
