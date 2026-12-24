"use client";

import type { PhotoCard } from "@ajinkyans/core";
import { memberPhotoWords } from "@/view-models/photo-words";
import { photoAlt } from "@/view-models/photograph-caption";
import type { useMyPhotos } from "@/view-models/use-my-photos";
import type { ActionTone } from "./action-tone";
import { PhotoActions } from "./photo-actions";
import { PhotoManage } from "./photo-manage";
import { PhotographGallery } from "./photograph-gallery";

// The photographs of a member's own screens (the Feed, a Batch page and Me), with everything a member can do with one. The family
// link draws PhotographGallery itself, with none of it.
export function MemberGallery({
  photos,
  empty,
  role,
  memberId,
  canRemove,
}: {
  photos: Omit<ReturnType<typeof useMyPhotos>, "refresh" | "empty">;
  empty: string;
  // The member's role, for the Share sheet. The server checks again whatever is shared.
  role: string;
  // Who is looking: their own photographs have no Report.
  memberId: string;
  // Whether the member may remove photographs from the viewer's details. The server checks again either way.
  canRemove: boolean;
}) {
  const actionsIn = (tone: ActionTone) => (photo: PhotoCard) => (
    <PhotoActions
      photoId={photo.id}
      updatedAt={photo.updated_at ?? null}
      role={role}
      held={photo.held === true}
      likes={photos.likes}
      memberId={memberId}
      uploader={{ id: photo.uploader_id, name: photo.uploader_username }}
      tone={tone}
    />
  );
  return (
    <PhotographGallery
      tiles={photos.tiles}
      imagesFor={photos.imagesFor}
      loading={photos.loading}
      error={photos.error}
      empty={empty}
      canLoadMore={photos.canLoadMore}
      moreFailed={photos.moreFailed}
      openPhoto={photos.openPhoto}
      detailHref={photos.openPhoto ? `/photo/${photos.openPhoto.id}` : null}
      hasPrevious={photos.hasPrevious}
      hasNext={photos.hasNext}
      altFor={photoAlt}
      wordsFor={memberPhotoWords}
      cardActionsFor={actionsIn("card")}
      actionsFor={(photo) => <PhotoManage photoId={photo.id} canRemove={canRemove} onRemoved={() => photos.removePhotograph(photo.id)} />}
      actionRowFor={actionsIn("viewer")}
      onLike={photos.likes.likeByGesture}
      onLoadMore={photos.loadMore}
      onOpen={photos.openPhotograph}
      onClose={photos.closePhotograph}
      onPrevious={photos.previousPhotograph}
      onNext={photos.nextPhotograph}
    />
  );
}
