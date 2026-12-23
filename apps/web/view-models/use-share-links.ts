"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { linkEndsInWords } from "@/lib/share-expiry";
import { listShareLinks, revokeShareLinkRequest, type OwnShareLinkRow } from "@/lib/share-link-request";

export type ShareLinkLine = { id: string; name: string; ends: string };

const queryKey = ["share-links"] as const;
const noLinks: ShareLinkLine[] = [];

// Only a batch link opens (the database's rule), so only batch links are listed.
function lines(links: readonly OwnShareLinkRow[]): ShareLinkLine[] {
  return links.flatMap((link) =>
    link.kind === "batch" && link.batchYear != null
      ? [{ id: link.id, name: copy.shared.linkName(link.batchYear), ends: linkEndsInWords(link.expiresAt) }]
      : [],
  );
}

/**
 * Settings' family links: the member's own links that still work, newest first, each named by its batch with when it
 * ends, and Revoke. The server lists and revokes them with its own client after checking the member. No link can be
 * extended here; sharing the batch again makes a fresh one. Always asked for afresh, so a link just made can be revoked.
 */
export function useShareLinks() {
  const queries = useQueryClient();
  const query = useQuery({ queryKey, queryFn: () => listShareLinks(), staleTime: 0 });
  const [busyId, setBusyId] = useState<string | null>(null);
  // One revoke at a time: a second tap waits for nothing and does nothing, even before the busy state has drawn.
  const inFlight = useRef(false);
  const links = query.data ? lines(query.data) : noLinks;

  async function revoke(id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusyId(id);
    try {
      if (!(await revokeShareLinkRequest(id))) {
        toast.error(copy.shared.revokeFailed);
        return;
      }
      toast.success(copy.shared.revoked);
      await queries.invalidateQueries({ queryKey });
    } finally {
      inFlight.current = false;
      setBusyId(null);
    }
  }

  return { loading: query.isLoading, failed: query.isError, links, busyId, revoke };
}
