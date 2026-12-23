"use client";

import { useMemo } from "react";
import { MEMBER_PATHS } from "@/lib/member-nav";
import { useLikes } from "@/view-models/use-likes";
import { PhotoActions } from "./photo-actions";

// The action row on a photograph's own page, which the server draws. The likes for this one photograph come with the page
// (the same call that read the photograph), so nothing is asked for here. A held photograph has no row. Once its uploader
// is blocked this page can no longer show it, so the member goes to the Feed.
export function PhotoPageActions({
  photoId,
  updatedAt,
  role,
  held,
  memberId,
  uploader,
  likes: seed,
}: {
  photoId: string;
  updatedAt: string | null;
  role: string;
  held: boolean;
  memberId: string;
  uploader: { id: string; name: string | null };
  likes: { count: number | null; liked: boolean };
}) {
  const shown = useMemo(
    () => (held ? [] : [{ id: photoId, like_count: seed.count, liked_by_me: seed.liked }]),
    [held, photoId, seed.count, seed.liked],
  );
  const likes = useLikes(shown);
  return (
    <PhotoActions
      photoId={photoId}
      updatedAt={updatedAt}
      role={role}
      held={held}
      likes={likes}
      memberId={memberId}
      uploader={uploader}
      leaveTo={MEMBER_PATHS.feed}
    />
  );
}
