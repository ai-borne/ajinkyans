"use client";

import { useEffect } from "react";
import { KEPT_PHOTOS_AGAIN_MS, KEPT_PHOTOS_REST_MS } from "@ajinkyans/core";
import { whenAppComesBack } from "@/lib/app-comes-back";
import { devicePhotos } from "@/lib/device-photos";
import { afterFirstPicture } from "@/lib/first-picture";
import { checkKeptPhotos } from "@/lib/kept-photos-check";
import { memberFetch } from "@/lib/member-fetch";

/**
 * Wipes the kept copies that this member may not see any more: when the app opens, after the first photograph is on the screen, and when
 * it comes back after a while, a longer one when it took many questions. After an answer that was not clear it asks again at the next return.
 */
export function useKeptPhotosCheck(memberId: string | null): void {
  useEffect(() => {
    if (!memberId) return;
    let clearAt = Number.NEGATIVE_INFINITY;
    let [asking, questions] = [false, 0];
    const ask: typeof memberFetch = (path, init) => ((questions += 1), memberFetch(path, init));
    const check = async () => {
      if (asking || Date.now() - clearAt < Math.max(KEPT_PHOTOS_AGAIN_MS, questions * KEPT_PHOTOS_REST_MS)) return;
      [asking, questions] = [true, 0];
      const clear = await checkKeptPhotos({ photos: devicePhotos(), ask });
      asking = false;
      if (clear) clearAt = Date.now();
    };
    const stops = [afterFirstPicture(() => void check()), whenAppComesBack(() => void check())];
    return () => stops.forEach((stop) => stop());
  }, [memberId]);
}
