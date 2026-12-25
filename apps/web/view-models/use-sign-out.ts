"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useUploadDoor } from "@/components/upload-door";
import { clearDeviceOnSignOut } from "@/lib/clear-device";
import { useSheet } from "./use-sheet";
import { useUnsentCount } from "./use-unsent-count";

/**
 * Signing out: whatever of the member's is kept on the device goes first, then the form is sent as it would have been. With photographs
 * that are not sent yet the member is asked first, in a sheet, and may wait instead. That closes by itself once all are sent.
 * `signingOut` is true from the press until the page is left, except while the member is asked.
 */
export function useSignOut() {
  const { stop } = useUploadDoor();
  const sheet = useSheet();
  const { show, close, open } = sheet;
  const { count, ask } = useUnsentCount(open);
  const leaving = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // One at a time, and it can be pressed again if leaving the page failed.
  const once = useCallback(async (work: () => Promise<void>) => {
    if (leaving.current) return;
    leaving.current = true;
    setSigningOut(true);
    await work();
    leaving.current = false;
  }, []);

  const askFirst = useCallback(() => {
    setSigningOut(false);
    show();
  }, [show]);

  const leave = useCallback(async () => {
    stop();
    await clearDeviceOnSignOut();
    form.current?.submit();
  }, [stop]);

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

  return { form, onSubmit, signingOut, sheet, count, onRemove: () => void once(leave) };
}
