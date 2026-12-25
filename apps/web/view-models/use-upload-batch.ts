"use client";

import { useState } from "react";

/** The batch of a post: said on one line when one is filled in, and a field once the member asks to change it, or when none is. */
export function useUploadBatch(filled: string) {
  const [typed, setTyped] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  return { year: typed ?? filled, onOneLine: filled !== "" && !changing, changing, change: () => setChanging(true), onYear: setTyped };
}
