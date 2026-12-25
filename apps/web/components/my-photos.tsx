"use client";

import type { MyPhotosOwner } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import type { AddRequest } from "@/lib/upload-entry";
import { useMe } from "@/view-models/use-me";
import { useOfferPhotoTools } from "@/view-models/use-photo-tools";
import { useShareSheet } from "@/view-models/use-share-sheet";
import { MemberGallery } from "./member-gallery";
import { OpenShareSheet } from "./open-share-sheet";
import { PhotoPageTitle } from "./photo-page-title";

// The Me tab: the member's own photographs newest first (held ones marked). Its layout and Share buttons are in the top bar.
// Adding one is the member layout's floating button, as on every tab.
export function MyPhotos({
  owner,
  role,
  add,
  canRemove = false,
}: {
  owner: MyPhotosOwner;
  // The member's role, for the Share sheet. The server checks again whatever is shared.
  role: string;
  // What the address asks for: the upload sheet at once, with a batch filled in if there is one.
  add: AddRequest;
  // Whether the member may remove photographs from the viewer's details. The server checks again either way.
  canRemove?: boolean;
}) {
  const photos = useMe(owner, add);
  const share = useShareSheet({ kind: "mine" }, { role });
  useOfferPhotoTools({ shown: true, filters: 0, onShare: share.sheet.show });
  return (
    <main>
      <PhotoPageTitle>{copy.profile.meTitle}</PhotoPageTitle>
      <MemberGallery photos={photos} empty={copy.profile.meEmpty} role={role} memberId={owner.id} canRemove={canRemove} />
      <OpenShareSheet share={share} />
    </main>
  );
}
