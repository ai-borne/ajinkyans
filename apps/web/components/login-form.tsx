"use client";

import { copy } from "@/content/copy";
import { useLogin } from "@/view-models/use-login";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

export function LoginForm({ siteKey, label = copy.login.continue }: { siteKey: string; label?: string }) {
  const login = useLogin();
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
    </div>
  );
}
