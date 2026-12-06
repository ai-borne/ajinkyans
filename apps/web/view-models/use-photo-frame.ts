"use client";

import { usePhotoUrl } from "@ajinkyans/core/client";
import { useSupabase } from "@/components/providers";

export function usePhotoFrame(id: string, variant: "display" | "master") {
  return usePhotoUrl(useSupabase(), id, variant);
}
