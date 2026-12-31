import { useEffect, useRef, useState } from "react";
import type { SignOutOutcome } from "@ajinkyans/core/sign-out";
import { askToFinishSignOut } from "@/lib/sign-out-request";

/** Tries once, each time the page is opened, to finish a sign-out, and says how that ended. Null until there is a clear answer. */
export function useUnfinishedSignOut(): SignOutOutcome | null {
  const [outcome, setOutcome] = useState<SignOutOutcome | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void askToFinishSignOut().then(setOutcome);
  }, []);
  return outcome;
}
