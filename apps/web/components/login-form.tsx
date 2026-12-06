"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useOptionalSupabase } from "./providers";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

export function LoginForm({ siteKey, error }: { siteKey: string; error?: string }) {
  const supabase = useOptionalSupabase();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((value: string) => setToken(value), []);

  async function signIn() {
    if (!supabase) {
      toast.error("Add Supabase keys before signing in");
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
        toast.error("The sign-in check failed. Try again.");
        return;
      }
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/enter` },
      });
      if (authError) toast.error(authError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid max-w-md gap-4">
      {error === "turnstile" ? <p className="text-sm text-maroon-800">Sign-in check expired. Try again.</p> : null}
      <TurnstileField siteKey={siteKey} action="login" onToken={onToken} />
      <Button disabled={busy || !token || !supabase} onClick={() => void signIn()} type="button">
        Continue with Google
      </Button>
    </div>
  );
}
