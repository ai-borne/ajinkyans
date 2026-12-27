"use client";

import { MAX_PHOTOS_PER_POST } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { useDropZone } from "@/view-models/use-drop-zone";
import { Button } from "./ui/button";
import { UploadPhotoRow } from "./upload-photo-row";

export type UploadPreview = {
  id: string;
  name: string;
  previewUrl: string;
  // Its small copy, once that is made. It is shown when the phone cannot draw the first one.
  copyUrl?: string;
  status: "idle" | "uploading" | "done" | "error";
  error: string | null;
  // What is happening to it, while it is on its way.
  note: string | null;
  // Whether it waits for the member to pass a check, so nothing about it is moving.
  held: boolean;
  // False once the send has reached this photograph, so it can no longer be taken out.
  canRemove: boolean;
};

// The photographs of the post: a button to choose them, then a row of what was chosen. It is also the drop zone: files let go anywhere
// on it are added the way chosen files are.
export function UploadPicker({
  busy,
  previews,
  onChoose,
  onFiles,
  onRemove,
  onCannotDraw,
}: {
  busy: boolean;
  previews: UploadPreview[];
  /** Asks the device for photographs (lib/photo-source.ts), so it is called straight from the tap. */
  onChoose: () => void;
  onFiles: (list: File[]) => void;
  onRemove: (id: string) => void;
  /** The phone cannot draw this one. */
  onCannotDraw: (id: string) => void;
}) {
  const { dragging, bind } = useDropZone({ onFiles, disabled: busy });
  return (
    <div
      role="group"
      aria-label={copy.upload.zoneLabel}
      className={cn(
        "grid gap-grid-1 rounded-md sm:border sm:border-dashed sm:border-border sm:p-grid-2",
        dragging && "sm:border-action sm:bg-surface-sunken",
      )}
      {...bind}
    >
      {previews.length > 0 ? (
        <UploadPhotoRow previews={previews} onMore={busy || previews.length >= MAX_PHOTOS_PER_POST ? null : onChoose} onRemove={onRemove} onCannotDraw={onCannotDraw} />
      ) : (
        <Button type="button" className="w-full sm:w-fit" disabled={busy} onClick={onChoose}>
          {copy.upload.pick}
        </Button>
      )}
      <p className="hidden text-base text-text-muted sm:block">{dragging ? copy.upload.dropActive : copy.upload.drop}</p>
    </div>
  );
}
