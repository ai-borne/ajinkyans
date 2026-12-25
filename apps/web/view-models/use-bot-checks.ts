"use client";

import { useMemo, useState } from "react";
import { copy } from "@/content/copy";
import { createTokenPool, tokenSlots, type TurnstileWidget } from "./upload-token";

/** The bot checks for an upload: one for every photograph each time it is sent, from a few of Cloudflare's widgets. */
export function useBotChecks() {
  const [ready, setReady] = useState(false);
  const [tokens] = useState(() => createTokenPool({ failed: copy.upload.failed }));
  const [pool] = useState(() => tokenSlots(tokens));
  const slots = useMemo(
    () =>
      pool.map((slot) => ({
        ...slot,
        onReady: (widget: TurnstileWidget) => {
          slot.onReady(widget);
          setReady(true);
        },
      })),
    [pool],
  );
  return { tokens, slots, ready };
}
