"use client";

import { useMemo } from "react";
import { useLikes } from "@/view-models/use-likes";
import { PhotoActions } from "./photo-actions";

// The action row on a photograph's own page, which the server draws: the likes for this one photograph are read here.
// A held photograph has no row, so nothing is read for it.
export function PhotoPageActions({ photoId, role, held }: { photoId: string; role: string; held: boolean }) {
  const shown = useMemo(() => (held ? [] : [{ id: photoId }]), [held, photoId]);
  const likes = useLikes(shown);
  return <PhotoActions photoId={photoId} role={role} held={held} likes={likes} />;
}
