"use client";

import { useRef } from "react";
import { copy } from "@/content/copy";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

export type UploadPreview = {
  id: string;
  name: string;
  previewUrl: string;
  status: "idle" | "uploading" | "done" | "error";
  error: string | null;
};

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
  return (
    <div className="grid gap-4">
      <input
        key={pickerKey}
        ref={inputRef}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        disabled={busy}
        onChange={(event) => {
          onFiles(event.target.files ?? []);
          event.currentTarget.value = "";
        }}
      />
      <Button
        type="button"
        className="min-h-11 w-full sm:w-fit"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {copy.upload.pick}
      </Button>
      {previews.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {previews.map((item) => (
            <li key={item.id} className="grid gap-2">
              <img
                src={item.previewUrl}
                alt=""
                className={cn(
                  "aspect-square w-full rounded-md object-cover",
                  item.status === "error" ? "border-2 border-maroon-800" : "border border-maroon-800/20",
                )}
              />
              <p className="truncate text-base text-ink-900">{item.name}</p>
              {item.status === "error" ? (
                <p className="text-base text-maroon-800">{item.error ?? copy.upload.rowFailed}</p>
              ) : null}
              {item.status === "done" ? <p className="text-base text-ink-900">{copy.upload.added}</p> : null}
              {item.status === "uploading" ? <p className="text-base text-ink-900/70">{copy.upload.busy}</p> : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                aria-label={copy.upload.removeNamed(item.name)}
                onClick={() => onRemove(item.id)}
              >
                {copy.upload.remove}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-base text-ink-900/70">{copy.upload.date}</p>
      <div
        className="hidden sm:grid gap-2 rounded-md border border-dashed border-maroon-800/30 bg-cream-50 p-4"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onFiles(event.dataTransfer.files);
        }}
      >
        <p className="text-base text-ink-900/80">{copy.upload.drop}</p>
      </div>
    </div>
  );
}
