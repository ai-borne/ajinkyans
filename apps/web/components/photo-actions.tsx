"use client";

import { copy } from "@/content/copy";
import { useDeletePhoto, useTagPhoto } from "@/view-models/use-photo-actions";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function DeletePhotoButton({ photoId }: { photoId: string }) {
  const action = useDeletePhoto(photoId);
  return (
    <Button disabled={action.busy} variant="outline" onClick={() => void action.remove()} type="button">
      {copy.photo.remove}
    </Button>
  );
}

export function TagForm({ photoId }: { photoId: string }) {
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
