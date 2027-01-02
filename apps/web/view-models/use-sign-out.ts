"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { SIGN_OUT_WAITS } from "@ajinkyans/core/sign-out";
import { useUploadDoor } from "@/components/upload-door";
import { clearDeviceOnSignOut } from "@/lib/clear-device";
import { deviceTimers } from "@/lib/timers";
import { useSheet } from "./use-sheet";
import { useUnsentCount } from "./use-unsent-count";

/**
 * Signing out: whatever of the member's is kept on the device goes first, then the form is sent as it would have been. With photographs
 * that are not sent yet the member is asked first, in a sheet, and may wait instead. That closes by itself once all are sent.
 * `signingOut` is true from the press until the page is left, except while the member is asked. If the server gives no answer the page is
 * not left: `unanswered` then says so, and the member can press again. An answer that comes later still leaves the page.
 */
export function useSignOut() {
  const { stop } = useUploadDoor();
  const sheet = useSheet();
  const { show, close, open } = sheet;
  const { count, ask } = useUnsentCount(open);
  const leaving = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const [unanswered, setUnanswered] = useState(false);
  const stopWaiting = useRef(() => {});
  const form = useRef<HTMLFormElement>(null);

  // One at a time: a second press would only make the server begin again.
  const once = useCallback(async (work: () => Promise<void>) => {
    if (leaving.current) return;
    leaving.current = true;
    setSigningOut(true);
    setUnanswered(false);
    await work();
  }, []);
  const stay = useCallback(() => {
    leaving.current = false;
    setSigningOut(false);
  }, []);

  const askFirst = useCallback(async () => {
    stay();
    show();
  }, [show, stay]);

  const leave = useCallback(async () => {
    stop();
    await clearDeviceOnSignOut();
    form.current?.submit();
    stopWaiting.current = deviceTimers().after(SIGN_OUT_WAITS.answer, () => {
      stay();
      setUnanswered(true);
    });
  }, [stay, stop]);
  useEffect(() => () => stopWaiting.current(), []);

  const onSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void once(async () => ((await ask()) > 0 ? askFirst() : leave()));
    },
    [ask, askFirst, leave, once],
  );

  useEffect(() => {
    if (open && count === 0) close();
  }, [close, count, open]);

  return { form, onSubmit, signingOut, unanswered, sheet, count, onRemove: () => void once(leave) };
}
