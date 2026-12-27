"use client";

import { useCallback, useState } from "react";
import { copy } from "@/content/copy";
import { requestAppleOff } from "@/lib/account-delete-request";
import type { AccountReturn } from "@/lib/account-return";

const words = copy.settings.deleteAccount.apple;
type AppleReturn = keyof typeof words.back;

export const isAppleReturn = (how: AccountReturn | null): how is AppleReturn => how !== null && how in words.back;

const openPage = (address: string) => window.location.assign(address);

/**
 * Deleting an account, for a member with Apple connected: Apple's sign-in is switched off first, on a visit to Apple's page.
 * "toDo" until that is done, "done" when they are back and it is, "without" when they can no longer use that Apple account.
 * Only the server knows whether it is really done, and `again` is for when it says no.
 */
export function useAppleOff({ connected, back, open = openPage }: { connected: boolean; back: AccountReturn | null; open?: (address: string) => void }) {
  const [step, setStep] = useState<"toDo" | "done" | "without" | null>(!connected ? null : back === "appleOff" ? "done" : "toDo");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(isAppleReturn(back) ? words.back[back] : null);

  const confirm = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    const answer = await requestAppleOff();
    if ("address" in answer) return open(answer.address);
    setMessage(answer.error);
    setBusy(false);
  }, [open]);

  const without = useCallback(() => {
    setStep("without");
    setMessage(null);
  }, []);

  const again = useCallback((why: string) => {
    setStep("toDo");
    setMessage(why);
  }, []);

  return { step, busy, message, confirm, without, again };
}
