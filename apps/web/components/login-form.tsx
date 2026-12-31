"use client";

import type { BrowserConfig } from "@/lib/browser-config";
import { useLogin } from "@/view-models/use-login";
import { ProviderButton, type SignInOffer } from "./provider-button";
import { TurnstileField } from "./turnstile-field";
import { UnfinishedSignOut, type UnfinishedWords } from "./unfinished-sign-out";
import { WipeDevicePhotos } from "./wipe-device-photos";

export function LoginForm({
  siteKey,
  supabase,
  offers,
  unfinished,
}: {
  siteKey: string;
  supabase: BrowserConfig | null;
  offers: readonly SignInOffer[];
  // A sign-out here that is still to be finished, with what to say of it, if there is anything.
  unfinished: { words: UnfinishedWords | null } | null;
}) {
  const login = useLogin(supabase);
  return (
    <div className="grid w-full max-w-md gap-4">
      <WipeDevicePhotos />
      {unfinished ? <UnfinishedSignOut words={unfinished.words} /> : null}
      <TurnstileField
        siteKey={siteKey}
        action="login"
        execution="execute"
        appearance="interaction-only"
        onToken={login.onToken}
        onReady={login.onReady}
        wanted={login.busy !== null}
      />
      <div className="grid gap-grid-1">
        {offers.map((offer) => (
          <ProviderButton
            key={offer.provider}
            {...offer}
            busy={login.busy === offer.provider}
            disabled={login.busy !== null || !login.ready}
            onPress={() => login.signIn(offer.provider)}
          />
        ))}
      </div>
      {login.error ? (
        <p role="alert" className="text-base text-error">
          {login.error}
        </p>
      ) : null}
    </div>
  );
}
