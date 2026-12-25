"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

// A chosen photograph in the upload list. A phone that cannot draw it, as Android cannot draw HEIC, shows a plain sign and not the
// browser's own broken picture. The reason is under the row once it has been tried.
export function UploadPreviewPicture({ url, failed }: { url: string; failed: boolean }) {
  const [undrawable, setUndrawable] = useState(false);
  const frame = cn("size-full rounded-md", failed ? "border-2 border-progress-failed" : "border border-border-subtle");
  if (undrawable) {
    return (
      <div data-no-preview="" className={cn(frame, "grid place-items-center bg-surface-sunken text-text-muted")}>
        <ImageOff className="size-8" aria-hidden="true" />
      </div>
    );
  }
  return <img src={url} alt="" className={cn(frame, "object-cover")} onError={() => setUndrawable(true)} />;
}
