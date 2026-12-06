"use client";

import { copy } from "@/content/copy";
import { usePhotoFrame } from "@/view-models/use-photo-frame";

export function PhotoFrame({
  id,
  alt,
  variant = "display",
}: {
  id: string;
  alt: string;
  variant?: "display" | "master";
}) {
  const query = usePhotoFrame(id, variant);
  if (query.isLoading) {
    return <div className="aspect-[4/3] animate-pulse rounded-md bg-cream-100" />;
  }
  if (query.error || !query.data) {
    return (
      <div className="flex aspect-[4/3] items-center rounded-md bg-cream-100 p-3 text-sm">
        {query.error instanceof Error ? query.error.message : copy.photo.unavailable}
      </div>
    );
  }
  return <img src={query.data} alt={alt} className="aspect-[4/3] w-full rounded-md object-cover" />;
}
