"use client";

import { copy } from "@/content/copy";
import { useLogin } from "@/view-models/use-login";
import { TurnstileField } from "./turnstile-field";
import { Button } from "./ui/button";

export function LoginForm({
  siteKey,
  error,
  label = copy.home.signIn,
  variant = "default",
}: {
  siteKey: string;
  error?: string;
  label?: string;
  variant?: "default" | "ghost";
}) {
  const login = useLogin();
  return (
    <div className={variant === "ghost" ? "inline-flex" : "grid max-w-md gap-4"}>
      {error === "turnstile" ? <p className="text-sm text-maroon-800">{copy.login.expired}</p> : null}
      <TurnstileField
        siteKey={siteKey}
        action="login"
        execution="execute"
        appearance="interaction-only"
        onToken={login.onToken}
        onReady={login.onReady}
      />
      <Button
        disabled={login.busy || !login.ready}
        onClick={() => login.signIn()}
        type="button"
        variant={variant}
        size={variant === "ghost" ? "sm" : "default"}
      >
        {login.busy ? copy.login.opening : label}
      </Button>
    </div>
  );
}
