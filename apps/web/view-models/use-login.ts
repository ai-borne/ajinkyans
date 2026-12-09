"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { useOptionalSupabase } from "@/components/providers";

export function useLogin() {
  const supabase = useOptionalSupabase();
  const [busy, setBusy] = useState(false);
  const waiting = useRef(false);
  const execute = useRef<(() => void) | null>(null);
  const startRef = useRef<(token: string) => Promise<void>>(async () => undefined);

  const start = useCallback(async (token: string) => {
    if (!supabase) {
      toast.error(copy.login.missingKeys);
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const clearance = await fetch("/api/v1/auth/turnstile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, action: "login" }),
      });
      if (!clearance.ok) {
        toast.error(copy.login.checkFailed);
        setBusy(false);
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/enter` },
      });
      if (error) {
        toast.error(error.message);
        setBusy(false);
      }
    } catch {
      toast.error(copy.login.checkFailed);
      setBusy(false);
    }
  }, [supabase]);

  useEffect(() => {
    startRef.current = start;
  }, [start]);

  const onToken = useCallback((value: string) => {
    if (!value) {
      if (waiting.current) {
        waiting.current = false;
        setBusy(false);
        toast.error(copy.login.checkFailed);
      }
      return;
    }
    if (waiting.current) {
      waiting.current = false;
      void startRef.current(value);
    }
  }, []);

  const onReady = useCallback((widget: { execute: () => void; reset: () => void }) => {
    execute.current = widget.execute;
    if (waiting.current) widget.execute();
  }, []);

  function signIn() {
    if (!supabase) {
      toast.error(copy.login.missingKeys);
      return;
    }
    waiting.current = true;
    setBusy(true);
    execute.current?.();
  }

  return { busy, onToken, onReady, signIn, ready: Boolean(supabase) };
}
