"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

// A chosen photograph in the upload list. A phone that cannot draw it, as Android cannot draw HEIC, shows the small copy once that is
// made, and until then a plain sign and not the browser's own broken picture. What is wrong with one is under the row once it has been tried.
export function UploadPreviewPicture({
  url,
  copyUrl,
  failed,
  onCannotDraw,
}: {
  url: string;
  copyUrl?: string;
  failed: boolean;
  /** The phone cannot draw the chosen file. */
  onCannotDraw: () => void;
}) {
  const [undrawable, setUndrawable] = useState<readonly string[]>([]);
  const shown = [url, copyUrl].find((address) => address && !undrawable.includes(address));
  const frame = cn("size-full rounded-md", failed ? "border-2 border-progress-failed" : "border border-border-subtle");
  if (!shown) {
    return (
      <div data-no-preview="" className={cn(frame, "grid place-items-center bg-surface-sunken text-text-muted")}>
        <ImageOff className="size-8" aria-hidden="true" />
      </div>
    );
  }
  const onError = () => {
    setUndrawable((known) => [...known, shown]);
    if (shown === url) onCannotDraw();
  };
  return <img src={shown} alt="" className={cn(frame, "object-cover")} onError={onError} />;
}
