"use client";

import type { PhotoCard } from "@ajinkyans/core";
import { canRemovePost } from "@/lib/photo-access";
import { photoAlt } from "@/view-models/photograph-caption";
import { mayReport } from "@/view-models/photo-action-items";
import { memberPostWords } from "@/view-models/post-card";
import type { useMyPhotos } from "@/view-models/use-my-photos";
import { memberViewerPhoto } from "@/view-models/viewer-photo";
import type { ActionTone } from "./action-tone";
import type { WithReport } from "./archive-lightbox";
import { PhotoActions } from "./photo-actions";
import { PhotoManage } from "./photo-manage";
import { PhotographGallery } from "./photograph-gallery";
import { ReportFlow } from "./report-button";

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
  const uploaderOf = (photo: PhotoCard) => ({ id: photo.uploader_id, name: photo.uploader_username });
  const actionsIn = (tone: ActionTone) => (photo: PhotoCard) => (
    <PhotoActions
      photoId={photo.id}
      updatedAt={photo.updated_at ?? null}
      role={role}
      held={photo.held === true}
      likes={photos.likes}
      memberId={memberId}
      uploader={uploaderOf(photo)}
      tone={tone}
    />
  );
  const reporting = (photo: PhotoCard): WithReport | undefined => {
    if (!mayReport({ held: photo.held === true, own: photo.uploader_id === memberId })) return undefined;
    return (menu) => (
      <ReportFlow photoId={photo.id} uploader={uploaderOf(photo)}>
        {menu}
      </ReportFlow>
    );
  };
  const manage = (photo: PhotoCard) => {
    const post = photos.postOf(photo.id);
    const offered = post && canRemovePost({ own: post.uploader_id === memberId, admin: canRemove, count: post.photo_count });
    return (
      <PhotoManage
        photoId={photo.id}
        tagged={photo.tagged_usernames}
        onTagged={() => photos.readTagsAgain(photo.id)}
        canRemove={canRemove}
        onRemoved={() => photos.removePhotograph(photo.id)}
        post={offered ? { id: post.id, count: post.photo_count, photoIds: post.photos.map(({ id }) => id), onRemoved: () => photos.removePost(post.id) } : undefined}
      />
    );
  };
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
      previousPhoto={photos.previousPhoto}
      nextPhoto={photos.nextPhoto}
      place={photos.place}
      viewerPhotoFor={memberViewerPhoto}
      altFor={photoAlt}
      wordsFor={memberPostWords}
      cardActionsFor={actionsIn("card")}
      actionsFor={manage}
      actionRowFor={actionsIn("viewer")}
      withReportFor={reporting}
      onLike={photos.likes.likeByGesture}
      onLoadMore={photos.loadMore}
      onOpen={photos.openPhotograph}
      onReachPost={photos.reachPost}
      onClose={photos.closePhotograph}
      onPrevious={photos.previousPhotograph}
      onNext={photos.nextPhotograph}
    />
  );
}
