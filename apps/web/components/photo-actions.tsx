import { LikeButton } from "./like-button";
import { ShareButton } from "./share-button";
import { copy } from "@/content/copy";
import type { LikesModel } from "@/view-models/use-likes";

// The one action row under a photograph, in the viewer and on its own page: Like (with its count) and Share, each at
// least 44px. A held photograph shows no row; the family view never draws one. Report joins in Phase 9.
export function PhotoActions({
  photoId,
  role,
  held,
  likes,
  tone = "page",
}: {
  photoId: string;
  // The member's role, for the Share sheet. The server checks again whatever is shared.
  role: string;
  held: boolean;
  likes: LikesModel;
  tone?: "page" | "viewer";
}) {
  if (held) return null;
  const like = likes.viewOf(photoId);
  return (
    <div role="group" aria-label={copy.likes.actions} className="flex flex-wrap items-center gap-grid-2">
      <LikeButton liked={like.liked} count={like.count} tone={tone} onToggle={() => void likes.toggle(photoId)} />
      <ShareButton context={{ kind: "photo", photoId }} role={role} variant={tone === "viewer" ? "viewer" : "outline"} />
    </div>
  );
}
