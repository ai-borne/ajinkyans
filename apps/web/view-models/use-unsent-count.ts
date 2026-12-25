"use client";

import { useCallback, useEffect, useState } from "react";
import { countUnsent } from "@/lib/unsent-count";
import { uploadStatus } from "@/lib/upload-status";

/** How many photographs are not sent yet: counted when asked, when `watching` begins, and again as the upload gets on meanwhile. */
export function useUnsentCount(watching: boolean) {
  const [count, setCount] = useState(0);
  const ask = useCallback(async () => {
    const now = await countUnsent();
    setCount(now);
    return now;
  }, []);
  useEffect(() => {
    if (!watching) return;
    const countAgain = () => void countUnsent().then(setCount);
    const stop = uploadStatus.watch(countAgain);
    // One may have been sent since it was last counted, before anybody listened.
    countAgain();
    return stop;
  }, [watching]);
  return { count, ask };
}
