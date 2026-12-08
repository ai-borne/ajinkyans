"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchDisplayUrls, type CoreClient } from "@ajinkyans/core/client";

export function useDisplayUrlMap(client: CoreClient | null, ids: readonly string[]) {
  return useQuery({
    queryKey: ["display-urls", ids] as const,
    enabled: Boolean(client) && ids.length > 0,
    staleTime: 10 * 60 * 1000,
    placeholderData: keepPreviousData,
    queryFn: () => fetchDisplayUrls(client as CoreClient, ids),
  });
}
