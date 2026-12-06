"use client";

import { copy } from "@/content/copy";
import { useLogin } from "@/view-models/use-login";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

export function LoginForm({ siteKey, error }: { siteKey: string; error?: string }) {
  const login = useLogin();
  return (
    <div className="grid max-w-md gap-4">
      {error === "turnstile" ? <p className="text-sm text-maroon-800">{copy.login.expired}</p> : null}
      <TurnstileField siteKey={siteKey} action="login" onToken={login.onToken} />
      <Button disabled={login.busy || !login.token || !login.ready} onClick={() => void login.signIn()} type="button">
        {copy.login.continue}
      </Button>
    </div>
  );
}
