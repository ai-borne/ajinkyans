"use client";

import { useCallback, useState } from "react";

// Which one item, if any, is waiting for the person to confirm a step that cannot be taken back (removing a
// photograph). Asking about another item replaces the question; cancelling or finishing clears it.
export function useConfirm() {
  const [target, setTarget] = useState<string | null>(null);
  return {
    target,
    ask: useCallback((id: string) => setTarget(id), []),
    clear: useCallback(() => setTarget(null), []),
  };
}
