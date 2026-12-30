"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { FeedPost } from "@ajinkyans/core/client";
import { whenPhotosGo } from "@/lib/gone-photos";

type Photo = { id: string };

/**
 * Starts a list again when a photograph it still shows is gone: removed, held, or by somebody now blocked. The pages before the newest
 * one stand as they were first shown, so a page that is read again does not change them. If nothing on the screen has gone, or only
 * what the member took out themselves, the list keeps its place. Somebody looking at another photograph is not disturbed: the list starts
 * again when they close it.
 */
export function useWhenGone({ earlier, shown, open, startOver }: { earlier: readonly FeedPost[]; shown: readonly Photo[]; open: Photo | null; startOver: () => void }): void {
  const queries = useQueryClient();
  const waiting = useRef(false);

  const lose = useEffectEvent((gone: ReadonlySet<string>) => {
    const onScreen = new Set(shown.map(({ id }) => id));
    if (!earlier.some(({ photos }) => photos.some(({ id }) => gone.has(id) && onScreen.has(id)))) return;
    if (open && !gone.has(open.id)) waiting.current = true;
    else startOver();
  });
  useEffect(() => whenPhotosGo(queries, (gone) => lose(gone)), [queries]);

  const looking = open != null;
  useEffect(() => {
    if (looking || !waiting.current) return;
    waiting.current = false;
    startOver();
  }, [looking, startOver]);
}
