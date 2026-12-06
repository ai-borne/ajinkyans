"use client";

import { usePhotoUrl } from "@ajinkyans/core/client";
import { useSupabase } from "./providers";

export function PhotoFrame({
  id,
  alt,
  variant = "display",
}: {
  id: string;
  alt: string;
  variant?: "display" | "master";
}) {
  const client = useSupabase();
  const query = usePhotoUrl(client, id, variant);
  if (query.isLoading) {
    return <div className="aspect-[4/3] animate-pulse rounded-md bg-cream-100" />;
  }
  if (query.error || !query.data) {
    return (
      <div className="flex aspect-[4/3] items-center rounded-md bg-cream-100 p-3 text-sm">
        {query.error instanceof Error ? query.error.message : "Photograph unavailable"}
      </div>
    );
  }
  return <img src={query.data} alt={alt} className="aspect-[4/3] w-full rounded-md object-cover" />;
}
