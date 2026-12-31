"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { FeedPost } from "@ajinkyans/core/client";
import { afterPaint } from "@/lib/after-paint";
import { whenAppComesBack } from "@/lib/app-comes-back";
import { devicePhotos } from "@/lib/device-photos";
import { whenPhotosGo } from "@/lib/gone-photos";
import { memberFetch } from "@/lib/member-fetch";
import { openListCheck, photosInMemory } from "@/lib/open-list-check";
import { pageHeld, whenLetGo } from "@/lib/page-hold";
import { photosOnScreen } from "@/lib/photos-on-screen";
import { useListsChanged } from "./use-lists-changed";
import { sheetOnTop } from "./use-sheet";

type Photo = { id: string };
type List = {
  /** Which list it is, whatever page it is on. */
  list: string;
  /** The posts before the newest page, as they were first shown. */
  earlier: readonly FeedPost[];
  /** Every photograph it shows now. */
  shown: readonly Photo[];
  open: Photo | null;
  /** Shows the list from its beginning, without these. */
  startAgain: (gone: string[]) => void;
};

/**
 * Starts a list again when a photograph it shows is gone: removed, held, or by somebody now blocked. It hears of it when a page is read
 * again, and it asks when the member comes back to the list, from another app or from another tab (packages/core/src/open-list-check.ts).
 * If nothing has gone, or only what the member took out themselves, the list keeps its place. Somebody who looks at another photograph, or
 * has a sheet open, to type or to choose photographs, is not disturbed: the list starts again once that is closed.
 */
export function useWhenGone({ list, earlier, shown, open, startAgain }: List): void {
  const queries = useQueryClient();
  const listsChanged = useListsChanged();
  const lost = useRef(new Set<string>());

  const goOn = useEffectEvent(() => {
    if (lost.current.size === 0) return;
    const looksAtOneGone = open != null && lost.current.has(open.id) && !sheetOnTop();
    if (!looksAtOneGone && (open != null || pageHeld())) return;
    const gone = [...lost.current];
    lost.current.clear();
    listsChanged();
    startAgain(gone);
  });
  const lose = useEffectEvent((gone: Iterable<string>) => {
    for (const id of gone) lost.current.add(id);
    goOn();
  });

  const isShown = (photoId: string) => shown.some(({ id }) => id === photoId);
  const readAgain = useEffectEvent((gone: ReadonlySet<string>) => {
    if (earlier.some(({ photos }) => photos.some(({ id }) => gone.has(id) && isShown(id)))) lose(gone);
  });
  useEffect(() => whenPhotosGo(queries, (gone) => readAgain(gone)), [queries]);

  const told = useEffectEvent((gone: string[]) => {
    void devicePhotos().forget(...gone);
    // Whatever is only in memory is read again before it is shown, also when the member leaves before this list could start again.
    listsChanged();
    if (gone.some(isShown)) lose(gone);
  });
  const ask = useEffectEvent(() => {
    const onScreen = [...(open ? [open.id] : []), ...photosOnScreen()];
    const loaded = [...shown.map(({ id }) => id), ...photosInMemory(queries, list)];
    void openListCheck(queries).comesBack(list, { onScreen, loaded }, memberFetch, (gone) => told(gone));
  });
  useEffect(() => {
    const cameBack = openListCheck(queries).open(list);
    const stops = [whenAppComesBack(() => ask()), cameBack ? afterPaint(() => ask()) : () => {}];
    return () => stops.forEach((stop) => stop());
  }, [list, queries]);

  useEffect(() => whenLetGo(() => goOn()), []);
  const looking = open != null;
  useEffect(() => {
    if (!looking) goOn();
  }, [looking]);
}
