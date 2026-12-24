"use client";

import type { ReactNode } from "react";
import type { PhotoLayout } from "@/lib/photo-layout";
import { PhotoLayoutContext, usePhotoLayoutChoice } from "@/view-models/use-photo-layout";

// Gives every list of photographs inside it the one layout, starting from the one the server read (lib/photo-layout-server.ts).
// The attribute is for the outlines (loading.tsx): they show before their script has come, so the stylesheet alone picks theirs.
export function PhotoLayoutProvider({ first, children }: { first: PhotoLayout; children: ReactNode }) {
  const choice = usePhotoLayoutChoice(first);
  return (
    <PhotoLayoutContext value={choice}>
      <div className="contents" data-photo-layout={choice.layout}>
        {children}
      </div>
    </PhotoLayoutContext>
  );
}
