"use client";

import type { SignInProvider } from "@ajinkyans/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "@/content/public-copy";
import type { BrowserConfig } from "@/lib/browser-config";
import { deviceDiagnostics, type DiagnosticReport } from "@/lib/diagnostics";

// Sign-in for the public pages. It must not pull the member code in with it: no toasts, no providers, and the Supabase
// browser client is loaded only when the button is pressed (import() makes it a separate download). Problems are shown
// as words on the page, through `error`.
export function useLogin(config: BrowserConfig | null) {
  // Which button was pressed, until it has led away or failed.
  const [busy, setBusy] = useState<SignInProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef<SignInProvider | null>(null);
  const execute = useRef<(() => void) | null>(null);
  const startRef = useRef<(token: string, provider: SignInProvider) => Promise<void>>(async () => undefined);

  // `why` is what is reported, for all but missing keys, which the deploy checks (lib/production-deploy.ts).
  const fail = useCallback((message: string, why?: Omit<DiagnosticReport, "area">) => {
    if (why) deviceDiagnostics().report({ area: "signIn", ...why });
    waiting.current = null;
    setError(message);
    setBusy(null);
  }, []);

  const start = useCallback(
    async (token: string, provider: SignInProvider) => {
      if (!config) return fail(copy.login.missingKeys);
      try {
        const clearance = await fetch("/api/v1/auth/turnstile", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token, action: "login" }),
        });
        if (!clearance.ok) return fail(copy.login.checkFailed, { step: "request", status: clearance.status });
        const { browserClient } = await import("@/lib/browser-client");
        const { error: oauthError } = await browserClient(config.url, config.anonKey).auth.signInWithOAuth({
          provider,
          options: { redirectTo: `${window.location.origin}/auth/callback` },
        });
        if (oauthError) fail(oauthError.message, { step: "provider", status: oauthError.status });
      } catch (error) {
        fail(copy.login.checkFailed, { step: "request", error });
      }
    },
    [config, fail],
  );

  useEffect(() => {
    startRef.current = start;
  }, [start]);

  const onToken = useCallback(
    (value: string) => {
      const provider = waiting.current;
      if (!provider) return;
      if (!value) return fail(copy.login.checkFailed, { step: "botCheck" });
      waiting.current = null;
      void startRef.current(value, provider);
    },
    [fail],
  );

  const onReady = useCallback((widget: { execute: () => void; reset: () => void }) => {
    execute.current = widget.execute;
    if (waiting.current) widget.execute();
  }, []);

  function signIn(provider: SignInProvider) {
    setError(null);
    if (!config) return fail(copy.login.missingKeys);
    waiting.current = provider;
    setBusy(provider);
    execute.current?.();
  }

  return { busy, error, onToken, onReady, signIn, ready: config !== null };
}
