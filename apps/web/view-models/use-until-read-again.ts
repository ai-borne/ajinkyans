"use client";

import { useState } from "react";

/**
 * What the member has just changed, kept until the list it stands in has been read again. `read` is that list as it is now, in letters.
 * Once it differs, what was kept is forgotten for good, also when the list later looks as it did before.
 */
export function useUntilReadAgain<Item>(read: string) {
  const [kept, setKept] = useState<{ since: string; items: readonly Item[] }>({ since: read, items: [] });
  const fresh = kept.since === read;
  if (!fresh) setKept({ since: read, items: [] });
  const items = fresh ? kept.items : [];
  return [items, (more: readonly Item[]) => setKept({ since: read, items: [...items, ...more] })] as const;
}
