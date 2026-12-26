"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import type { CoreClient } from "@ajinkyans/core/client";
import { deviceConnection } from "@/lib/connection";
import { deviceDiagnostics } from "@/lib/diagnostics";
import { memberFetch } from "@/lib/member-fetch";
import { UploadFailure } from "@/lib/upload-failure";
import { uploaderHeaders } from "./session-headers";

const SIGNED_OUT = 401;

/**
 * Whether the server lets this member go on. It verifies the proof itself. A session that has ended, or is another member's by now, is
 * nothing a check could mend: then the photographs go on too, and are told so.
 */
async function mayGoOn(client: Pick<CoreClient, "auth">, memberId: string | null, token: string): Promise<boolean> {
  try {
    const answer = await memberFetch("/api/v1/uploads/check", {
      method: "POST",
      headers: { "content-type": "application/json", ...(await uploaderHeaders(client, memberId)) },
      body: JSON.stringify({ token }),
    });
    // What it refused, the server has reported.
    return answer.ok || answer.status === SIGNED_OUT;
  } catch (error) {
    if (error instanceof UploadFailure) return true;
    if (!deviceConnection().now().offline) deviceDiagnostics().report({ area: "upload", step: "botCheck", error });
    return false;
  }
}

/**
 * The rare check that a person is there, for a member who has added a great many photographs. The sending asks for it and waits; the
 * upload sheet draws it, and nothing else does. After one that failed the member asks for the next, so it never goes round by itself.
 */
export function useUploadCheck(client: Pick<CoreClient, "auth">, member: Readonly<RefObject<string | null>>) {
  const [needed, setNeeded] = useState(false);
  const [failed, setFailed] = useState(false);
  // A new number draws a new check.
  const [round, setRound] = useState(0);
  const goOn = useRef<(() => void) | null>(null);
  const asking = useRef(false);
  const broken = useRef(false);

  const fresh = useCallback(() => {
    broken.current = false;
    setFailed(false);
    setRound((times) => times + 1);
  }, []);
  const ask = useCallback(
    (passed: () => void) => {
      goOn.current = passed;
      fresh();
      setNeeded(true);
    },
    [fresh],
  );
  const drop = useCallback(() => {
    goOn.current = null;
    setNeeded(false);
  }, []);
  const onToken = useCallback(
    async (token: string) => {
      if (!goOn.current || asking.current) return;
      if (!token) {
        // Cloudflare's widget may say so again and again.
        if (!broken.current && !deviceConnection().now().offline) deviceDiagnostics().report({ area: "upload", step: "botCheck" });
        broken.current = true;
        setFailed(true);
        return;
      }
      asking.current = true;
      const passed = await mayGoOn(client, member.current, token);
      asking.current = false;
      if (!passed) return setFailed(true);
      const next = goOn.current as (() => void) | null;
      drop();
      next?.();
    },
    [client, drop, member],
  );

  return { needed, failed, round, ask, drop, onToken, onAgain: fresh };
}
