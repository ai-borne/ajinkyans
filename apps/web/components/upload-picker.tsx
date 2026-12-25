"use client";

import { useRef } from "react";
import { X } from "lucide-react";
import { copy } from "@/content/copy";
import { UPLOAD_ACCEPT } from "@/lib/upload-accept";
import { cn } from "@/lib/utils";
import { useDropZone } from "@/view-models/use-drop-zone";
import { Button } from "./ui/button";

export type UploadPreview = {
  id: string;
  name: string;
  previewUrl: string;
  status: "idle" | "uploading" | "done" | "error";
  error: string | null;
  // What is happening to it, while it is on its way.
  note: string | null;
  // False once the send has reached this photograph, so it can no longer be taken out.
  canRemove: boolean;
};

// The picker is also the drop zone: files let go anywhere on it are added the way chosen files are.
export function UploadPicker({
  pickerKey,
  busy,
  previews,
  onFiles,
  onRemove,
}: {
  pickerKey: number;
  busy: boolean;
  previews: UploadPreview[];
  onFiles: (list: FileList | File[]) => void;
  onRemove: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { dragging, bind } = useDropZone({ onFiles, disabled: busy });
  return (
    <div
      role="group"
      aria-label={copy.upload.zoneLabel}
      className={cn(
        "grid gap-grid-2 rounded-md sm:border sm:border-dashed sm:border-border sm:p-grid-3",
        dragging && "sm:border-action sm:bg-surface-sunken",
      )}
      {...bind}
    >
      <input
        key={pickerKey}
        ref={inputRef}
        className="sr-only"
        type="file"
        accept={UPLOAD_ACCEPT}
        multiple
        tabIndex={-1}
        aria-hidden="true"
        disabled={busy}
        onChange={(event) => {
          onFiles(event.target.files ?? []);
          event.currentTarget.value = "";
        }}
      />
      <Button type="button" className="w-full sm:w-fit" disabled={busy} onClick={() => inputRef.current?.click()}>
        {copy.upload.pick}
      </Button>
      <p className="hidden text-base text-text-muted sm:block">{dragging ? copy.upload.dropActive : copy.upload.drop}</p>
      {previews.length > 0 ? (
        <ul className="grid grid-cols-2 gap-grid-2 sm:grid-cols-3">
          {previews.map((item, index) => (
            <li key={item.id} className="grid content-start gap-grid-1">
              <img
                src={item.previewUrl}
                alt=""
                className={cn(
                  "aspect-square w-full rounded-md object-cover",
                  item.status === "error" ? "border-2 border-progress-failed" : "border border-border-subtle",
                )}
              />
              <div className="flex items-center gap-grid-1">
                <p className="min-w-0 flex-1 truncate text-base text-text">{item.name}</p>
                <Button
                  type="button"
                  variant="ghost"
                  className="shrink-0 px-0"
                  disabled={!item.canRemove}
                  aria-label={copy.upload.removePhoto(index + 1)}
                  onClick={() => onRemove(item.id)}
                >
                  <X className="size-5" aria-hidden="true" />
                </Button>
              </div>
              {item.status === "error" ? (
                <p className="text-base text-progress-failed">{item.error ?? copy.upload.rowFailed}</p>
              ) : null}
              {item.status === "done" ? <p className="text-base text-text">{copy.upload.added}</p> : null}
              {item.note ? <p className="text-base text-text-muted">{item.note}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-base text-text-muted">{copy.upload.date}</p>
    </div>
  );
}
