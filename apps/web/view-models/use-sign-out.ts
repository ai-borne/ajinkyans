"use client";

import { useCallback, useRef, type FormEvent } from "react";
import { devicePhotos } from "@/lib/device-photos";

/** Signing out: the photographs kept on the device go first, then the form is sent as it would have been. */
export function useSignOut() {
  const leaving = useRef(false);

  const onSubmit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    const form = event.currentTarget;
    await devicePhotos().clearOnSignOut();
    form.submit();
    leaving.current = false;
  }, []);

  return { onSubmit };
}
