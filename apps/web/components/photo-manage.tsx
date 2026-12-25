"use client";

import { copy } from "@/content/copy";
import { useConfirm } from "@/view-models/use-confirm";
import { useDeletePhoto, useDeletePost, useTagPhoto, type RemovablePost } from "@/view-models/use-photo-actions";
import { ConfirmRemove } from "./confirm-remove";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

// Managing a photograph, on its own page and in the viewer's details sheet: tag school numbers, and remove it when the
// member may, or the whole post it is in (the server checks again either way). Like and Share are the action row (photo-actions.tsx).
export function PhotoManage({
  photoId,
  canRemove,
  onRemoved,
  post,
}: {
  photoId: string;
  canRemove: boolean;
  onRemoved?: () => void;
  // The post the photograph is in, only when this member may remove it.
  post?: RemovablePost;
}) {
  return (
    <>
      <TagForm photoId={photoId} />
      {canRemove ? <DeletePhotoButton photoId={photoId} onRemoved={onRemoved} /> : null}
      {post ? <DeletePostButton post={post} /> : null}
    </>
  );
}

function DeletePhotoButton({ photoId, onRemoved }: { photoId: string; onRemoved?: () => void }) {
  const action = useDeletePhoto(photoId, onRemoved);
  const confirm = useConfirm();
  return (
    <ConfirmRemove
      asking={confirm.target === photoId}
      busy={action.busy}
      onAsk={() => confirm.ask(photoId)}
      onConfirm={() => void action.remove()}
      onCancel={confirm.clear}
    />
  );
}

function DeletePostButton({ post }: { post: RemovablePost }) {
  const action = useDeletePost(post);
  const confirm = useConfirm();
  return (
    <ConfirmRemove
      label={copy.post.remove}
      question={copy.post.removeAsk(post.count)}
      asking={confirm.target === post.id}
      busy={action.busy}
      onAsk={() => confirm.ask(post.id)}
      onConfirm={() => void action.remove()}
      onCancel={confirm.clear}
    />
  );
}

function TagForm({ photoId }: { photoId: string }) {
  const action = useTagPhoto(photoId);
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={action.onSubmit}>
      <label className="grid gap-1 text-base">
        {copy.photo.tagLabel}
        <Input name="schoolNumbers" placeholder={copy.photo.tagPlaceholder} />
      </label>
      <Button disabled={action.busy} type="submit">
        {copy.photo.tag}
      </Button>
    </form>
  );
}
