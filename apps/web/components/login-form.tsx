"use client";

import { copy } from "@/content/copy";
import type { BrowserConfig } from "@/lib/browser-config";
import { useLogin } from "@/view-models/use-login";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

export function LoginForm({
  siteKey,
  supabase,
  label = copy.login.continue,
}: {
  siteKey: string;
  supabase: BrowserConfig | null;
  label?: string;
}) {
  const login = useLogin(supabase);
  return (
    <div className="grid w-full max-w-md gap-4">
      <TurnstileField
        siteKey={siteKey}
        action="login"
        execution="execute"
        appearance="interaction-only"
        onToken={login.onToken}
        onReady={login.onReady}
      />
      <Button className="w-full" disabled={login.busy || !login.ready} onClick={() => login.signIn()} type="button">
        {login.busy ? copy.login.opening : label}
      </Button>
      {login.error ? (
        <p role="alert" className="text-base text-maroon-800">
          {login.error}
        </p>
      ) : null}
    </div>
  );
}
