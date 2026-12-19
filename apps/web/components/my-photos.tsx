"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type { MyPhotosOwner } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { photoAlt } from "@/view-models/photograph-caption";
import { useMe } from "@/view-models/use-me";
import { PhotoActions } from "./photo-actions";
import { PhotoManage } from "./photo-manage";
import { PhotographGallery } from "./photograph-gallery";
import { ShareButton } from "./share-button";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

// The Me tab: a title with Share and the Add button, the member's own photographs newest first (held ones marked), and the upload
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
    <main className="grid gap-grid-3">
      <div className="flex flex-wrap items-center justify-between gap-grid-2">
        <h1 className="text-4xl text-heading">{copy.profile.meTitle}</h1>
        <div className="flex flex-wrap items-center gap-grid-2">
          <ShareButton context={{ kind: "mine" }} role={role} />
          <Button type="button" onClick={sheet.show}>
            <Plus aria-hidden="true" className="size-5" />
            {copy.profile.addPhotograph}
          </Button>
        </div>
      </div>
      <PhotographGallery
        tiles={photos.tiles}
        imagesFor={photos.imagesFor}
        loading={photos.loading}
        error={photos.error}
        empty={copy.profile.meEmpty}
        canLoadMore={photos.canLoadMore}
        openPhoto={photos.openPhoto}
        detailHref={photos.openPhoto ? `/photo/${photos.openPhoto.id}` : null}
        hasPrevious={photos.hasPrevious}
        hasNext={photos.hasNext}
        altFor={photoAlt}
        actionsFor={(photo) => (
          <PhotoManage photoId={photo.id} canRemove={canRemove} onRemoved={() => photos.removePhotograph(photo.id)} />
        )}
        actionRowFor={(photo) => (
          <PhotoActions
            photoId={photo.id}
            role={role}
            held={photo.held === true}
            likes={photos.likes}
            memberId={owner.id}
            uploader={{ id: photo.uploader_id, name: photo.uploader_username }}
            tone="viewer"
          />
        )}
        onLike={photos.likes.likeByGesture}
        onLoadMore={photos.loadMore}
        onOpen={photos.openPhotograph}
        onClose={photos.closePhotograph}
        onPrevious={photos.previousPhotograph}
        onNext={photos.nextPhotograph}
      />
      <Sheet open={sheet.open} onClose={sheet.close} dialogRef={sheet.dialogRef} title={copy.upload.title}>
        {children}
      </Sheet>
    </main>
  );
}
