import { Fragment, type ReactNode } from "react";
import { copy } from "@/content/copy";
import { photoActionItems, type PhotoActionId } from "@/view-models/photo-action-items";
import type { LikesModel } from "@/view-models/use-likes";
import { LikeButton } from "./like-button";
import { ReportButton } from "./report-button";
import { ShareButton } from "./share-button";

// The one action row under a photograph, in the viewer and on its own page: Like (with its count), Share and Report,
// each with room for a finger. The member's own photograph has no Report. A held photograph shows no row; the family view
// never draws one. Which items show is decided in view-models/photo-action-items.ts.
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
  tone?: "page" | "viewer";
}) {
  const items = photoActionItems({ held, own: uploader.id === memberId });
  if (items.length === 0) return null;
  const like = likes.viewOf(photoId);
  const draw: Record<PhotoActionId, () => ReactNode> = {
    like: () => <LikeButton liked={like.liked} count={like.count} tone={tone} onToggle={() => void likes.toggle(photoId)} />,
    share: () => <ShareButton context={{ kind: "photo", photoId, updatedAt }} role={role} variant={tone === "viewer" ? "viewer" : "outline"} />,
    report: () => <ReportButton photoId={photoId} uploader={uploader} tone={tone} leaveTo={leaveTo} />,
  };
  return (
    <div role="group" aria-label={copy.likes.actions} className="flex flex-wrap items-center gap-grid-2">
      {items.map((item) => (
        <Fragment key={item}>{draw[item]()}</Fragment>
      ))}
    </div>
  );
}
