"use client";

import { copy } from "@/content/copy";
import { useLogin } from "@/view-models/use-login";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

export function LoginForm({ siteKey }: { siteKey: string }) {
  const login = useLogin();
  return (
    <div className="grid max-w-md gap-4">
      <TurnstileField
        siteKey={siteKey}
        action="login"
        execution="execute"
        appearance="interaction-only"
        onToken={login.onToken}
        onReady={login.onReady}
      />
      <Button disabled={login.busy || !login.ready} onClick={() => login.signIn()} type="button">
        {login.busy ? copy.login.opening : copy.home.signIn}
      </Button>
    </div>
  );
}
