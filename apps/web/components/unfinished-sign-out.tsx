"use client";

import { useUnfinishedSignOut } from "@/view-models/use-unfinished-sign-out";

export type UnfinishedWords = { waiting: string; done: string };

// In the sign-in form, for a member whose sign-out could not be finished everywhere. The words come from the server, which
// puts this into the page only for them. With no words, or once nobody knows how that sign-out ended, nothing is said about other devices.
export function UnfinishedSignOut({ words }: { words: UnfinishedWords | null }) {
  const outcome = useUnfinishedSignOut();
  if (!words || outcome === "lost" || outcome === "none") return null;
  return (
    <p role="status" className="max-w-reading text-base text-text">
      {outcome === "finished" ? words.done : words.waiting}
    </p>
  );
}
