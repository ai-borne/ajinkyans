import { useEffect, useRef, useState } from "react";
import { askToFinishSignOut } from "@/lib/sign-out-request";

/** Tries once, each time the page is opened, to finish a sign-out, and says whether that is done. */
export function useUnfinishedSignOut(): boolean {
  const [done, setDone] = useState(false);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void askToFinishSignOut().then(setDone);
  }, []);
  return done;
}
