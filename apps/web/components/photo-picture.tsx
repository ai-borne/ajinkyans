"use client";

import type { ReactNode } from "react";
import type { Size } from "@ajinkyans/core";
import type { PlaceholderTone } from "@/lib/photo-placeholder";
import { cn } from "@/lib/utils";
import { useTileReveal } from "@/view-models/use-tile-reveal";
import { placeholderClass } from "./placeholder-class";

export type PictureProps = {
  url: string | null;
  // The picture's own width and height, which tell the browser its shape before it has arrived.
  size: Size;
  placeholder: PlaceholderTone;
  alt: string;
  // One of the first the member sees. On a slow line it comes ahead of the app's scripts; any other waits until it is near.
  first?: boolean;
};

// A photograph's picture in a list, filling the box around it over a soft colour until it has come. "cover" crops it to the box, as
// a square of the grid does; "contain" always shows the whole of it.
export function PhotoPicture({ url, size, placeholder, alt, first = false, fit, children }: PictureProps & { fit: "cover" | "contain"; children?: ReactNode }) {
  const { visible, fades, watch, onLoad, onError } = useTileReveal(url);
  return (
    <span className={cn("relative block size-full overflow-hidden", placeholderClass[placeholder], !url && fades && "animate-pulse")}>
      {url ? (
        <img
          ref={watch}
          src={url}
          alt={alt}
          width={size.width}
          height={size.height}
          loading={first ? "eager" : "lazy"}
          fetchPriority={first ? "high" : undefined}
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "h-full w-full",
            fit === "cover" ? "object-cover" : "object-contain",
            visible ? "opacity-100" : "opacity-0",
            fades && "transition-opacity duration-300 ease-out",
          )}
        />
      ) : null}
      {children}
    </span>
  );
}
