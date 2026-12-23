"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Called after the member has changed something a kept list shows (removed or added a photograph, changed their name).
 * Every list is read again the next time it is opened, instead of being shown as it was for up to a minute. The one on
 * screen is left as it is: it already shows the change.
 */
export function useListsChanged(): () => void {
  const queries = useQueryClient();
  return useCallback(() => void queries.invalidateQueries({ refetchType: "none" }), [queries]);
}
