"use client";

import type { ReactNode } from "react";
import type { MyPhotosOwner } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { useMe } from "@/view-models/use-me";
import { AddFace, ArchiveHeader } from "./archive-header";
import { MemberGallery } from "./member-gallery";
import { PhotoLayoutSwitch } from "./photo-layout-switch";
import { ShareButton } from "./share-button";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

// The Me tab: a title with the Grid or Single switch, Share and the Add button, the member's own photographs newest first (held ones marked), and the upload
// form in a sheet. The form is handed in by the page, so this screen draws only what it is given.
export function MyPhotos({
  owner,
  role,
  startAdding,
  canRemove = false,
  children,
}: {
  owner: MyPhotosOwner;
  // The member's role, for the Share sheet. The server checks again whatever is shared.
  role: string;
  startAdding: boolean;
  // Whether the member may remove photographs from the viewer's details. The server checks again either way.
  canRemove?: boolean;
  children: ReactNode;
}) {
  const { photos, sheet } = useMe(owner, startAdding);
  return (
    <main className="flex flex-col gap-grid-3">
      <ArchiveHeader title={copy.profile.meTitle}>
        <PhotoLayoutSwitch />
        <ShareButton context={{ kind: "mine" }} role={role} compact />
        <Button type="button" onClick={sheet.show}>
          <AddFace />
        </Button>
      </ArchiveHeader>
      <MemberGallery photos={photos} empty={copy.profile.meEmpty} role={role} memberId={owner.id} canRemove={canRemove} />
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.upload.title}>
        {children}
      </Sheet>
    </main>
  );
}
