"use client";

import { useMemo } from "react";
import { MEMBER_PATHS } from "@/lib/member-nav";
import { useLikes } from "@/view-models/use-likes";
import { PhotoActions } from "./photo-actions";

// The action row on a photograph's own page, which the server draws: the likes for this one photograph are read here.
// A held photograph has no row, so nothing is read for it. Once its uploader is blocked this page can no longer show
// it, so the member goes to the Feed.
export function PhotoPageActions({
  photoId,
  role,
  held,
  memberId,
  uploader,
}: {
  photoId: string;
  role: string;
  held: boolean;
  memberId: string;
  uploader: { id: string; name: string | null };
}) {
  const shown = useMemo(() => (held ? [] : [{ id: photoId }]), [held, photoId]);
  const likes = useLikes(shown);
  return (
    <PhotoActions photoId={photoId} role={role} held={held} likes={likes} memberId={memberId} uploader={uploader} leaveTo={MEMBER_PATHS.feed} />
  );
}
