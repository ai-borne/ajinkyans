"use client";

import { copy } from "@/content/copy";
import { useDeletePhoto, useTagPhoto } from "@/view-models/use-photo-actions";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

// Managing a photograph, on its own page and in the viewer's details sheet: tag school numbers, and remove it when the
// member may (the server checks again either way). Like and Share are the action row (photo-actions.tsx).
export function PhotoManage({ photoId, canRemove, onRemoved }: { photoId: string; canRemove: boolean; onRemoved?: () => void }) {
  return (
    <>
      <TagForm photoId={photoId} />
      {canRemove ? <DeletePhotoButton photoId={photoId} onRemoved={onRemoved} /> : null}
    </>
  );
}

function DeletePhotoButton({ photoId, onRemoved }: { photoId: string; onRemoved?: () => void }) {
  const action = useDeletePhoto(photoId, onRemoved);
  return (
    <Button disabled={action.busy} variant="outline" onClick={() => void action.remove()} type="button">
      {copy.photo.remove}
    </Button>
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
