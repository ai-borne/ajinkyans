"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { requestFamilyLink, type FamilyLinkAnswer } from "@/lib/family-link-request";
import { browserShare, type NativeShare } from "@/lib/native-share";

export type ReplaceFamilyLinkDeps = {
  native: Pick<NativeShare, "copy">;
  request: (kind: "replace") => Promise<FamilyLinkAnswer>;
};

/**
 * An admin replacing the family link in Settings: the old link stops working for everyone, and the new one is copied.
 * The route checks again that the member is an admin (app/api/v1/glance/rotate/route.ts).
 */
export function useReplaceFamilyLink(deps: Partial<ReplaceFamilyLinkDeps> = {}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const depsRef = useRef(deps);

  useEffect(() => {
    depsRef.current = deps;
  });

  const replace = useCallback(async () => {
    const native = depsRef.current.native ?? browserShare();
    const request = depsRef.current.request ?? ((kind: "replace") => requestFamilyLink(kind));
    setBusy(true);
    setMessage(null);
    setFallbackUrl(null);
    try {
      const answer = await request("replace");
      if ("error" in answer) {
        setMessage(answer.error);
        return;
      }
      const result = await native.copy(answer.url);
      setMessage(result === "copied" ? copy.glance.replaced : result === "blocked" ? copy.glance.ready : copy.glance.failed);
      setFallbackUrl(result === "blocked" ? answer.url : null);
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, message, fallbackUrl, replace };
}
