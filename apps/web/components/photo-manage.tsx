"use client";

import { copy } from "@/content/copy";
import { useConfirm } from "@/view-models/use-confirm";
import { useDeletePhoto, useDeletePost, useTagPhoto, type RemovablePost } from "@/view-models/use-photo-actions";
import { ConfirmRemove } from "./confirm-remove";
import { TaggedPeople } from "./tagged-people";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

// Managing a photograph, on its own page and in the viewer's details sheet: tag school numbers and take tags off,
// and remove it when the member may, or the whole post it is in (the server checks again either way). Like and Share are the action row (photo-actions.tsx).
export function PhotoManage({
  photoId,
  tagged,
  onTagged,
  canRemove,
  onRemoved,
  post,
}: {
  photoId: string;
  // Who is tagged, as the list the photograph came in says it: a name, or the number where no member has it.
  tagged: readonly string[];
  // Its tags changed: one was added or taken off.
  onTagged?: () => void;
  canRemove: boolean;
  onRemoved?: () => void;
  // The post the photograph is in, only when this member may remove it.
  post?: RemovablePost;
}) {
  return (
    <>
      <TagForm photoId={photoId} tagged={tagged} onTagged={onTagged} />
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

function TagForm({ photoId, tagged, onTagged }: { photoId: string; tagged: readonly string[]; onTagged?: () => void }) {
  const action = useTagPhoto(photoId, tagged, onTagged);
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={action.onSubmit}>
      <TaggedPeople photoId={photoId} listed={tagged} tagged={action.tagged} onChanged={onTagged} />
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
