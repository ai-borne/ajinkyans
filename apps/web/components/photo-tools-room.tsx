"use client";

import type { ReactNode } from "react";
import { OfferPhotoToolsContext, PhotoToolsContext, usePhotoToolsRoom } from "@/view-models/use-photo-tools";

// Around the header and the page, so a screen of photographs can tell the top bar what its buttons do.
export function PhotoToolsRoom({ children }: { children: ReactNode }) {
  const [offer, setOffer] = usePhotoToolsRoom();
  return (
    <OfferPhotoToolsContext value={setOffer}>
      <PhotoToolsContext value={offer}>{children}</PhotoToolsContext>
    </OfferPhotoToolsContext>
  );
}
