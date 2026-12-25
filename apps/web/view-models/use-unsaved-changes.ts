"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { leaveGuard, type WayOut } from "@/lib/leave-guard";
import { afterStepBack, stepBack } from "@/lib/step-back";
import { useSheet } from "./use-sheet";

/**
 * Asks before a member leaves a screen that has something unsaved on it, by a link or by Back. Closing the question in any way
 * is staying, with everything as it was. `discard` puts the screen back to what is saved, once the member has said to leave.
 */
export function useUnsavedChanges(unsaved: boolean, discard: () => void) {
  const router = useRouter();
  const { open, show, close, dialogRef } = useSheet();
  const held = useRef(unsaved);
  const way = useRef<WayOut>(null);

  // At the first change, and again when the question has been closed: Back took the last stop off.
  useEffect(() => {
    held.current = unsaved;
    if (unsaved && !open) leaveGuard.arm();
  }, [unsaved, open]);

  useEffect(
    () =>
      leaveGuard.watch({
        unsaved: () => held.current,
        stopped: (to) => {
          way.current = to;
          show();
        },
      }),
    [show],
  );

  const leave = useCallback(() => {
    held.current = false;
    discard();
    const to = way.current;
    // The question is a step in the history too. Once that is off, a link takes the place of the stop under it.
    const go = () => (to === null ? stepBack() : router.replace(to));
    close();
    if (!afterStepBack(go)) go();
  }, [close, discard, router]);

  return { asking: open, stay: close, leave, dialogRef };
}
