"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

/** After a photograph's tags changed: the page and any photograph list read theirs again. `onChanged` lets a list ask for this one. */
export function useTagsChanged(onChanged?: () => void) {
  const router = useRouter();
  const queries = useQueryClient();
  return async () => {
    onChanged?.();
    router.refresh();
    await queries.invalidateQueries();
  };
}
