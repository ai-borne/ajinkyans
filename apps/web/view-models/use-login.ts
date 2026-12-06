"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { copy } from "@/content/copy";
import { useOptionalSupabase } from "@/components/providers";

export function useLogin() {
  const supabase = useOptionalSupabase();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((value: string) => setToken(value), []);

  async function signIn() {
    if (!supabase) {
      toast.error(copy.login.missingKeys);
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
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/enter` },
      });
      if (error) toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return { token, busy, onToken, signIn, ready: Boolean(supabase) };
}
