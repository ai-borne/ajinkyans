"use client";

import type { MyPhotosOwner } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import type { AddRequest } from "@/lib/upload-entry";
import { useMe } from "@/view-models/use-me";
import { ArchiveHeader } from "./archive-header";
import { MemberGallery } from "./member-gallery";
import { PhotoLayoutSwitch } from "./photo-layout-switch";
import { ShareButton } from "./share-button";

// The Me tab: a title with the Grid or Single switch and Share, and the member's own photographs newest first (held ones marked).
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
  return (
    <main className="flex flex-col gap-grid-3">
      <ArchiveHeader title={copy.profile.meTitle}>
        <PhotoLayoutSwitch />
        <ShareButton context={{ kind: "mine" }} role={role} compact />
      </ArchiveHeader>
      <MemberGallery photos={photos} empty={copy.profile.meEmpty} role={role} memberId={owner.id} canRemove={canRemove} />
    </main>
  );
}
