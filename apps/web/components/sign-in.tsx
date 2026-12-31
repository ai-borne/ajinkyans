import { lazy, Suspense } from "react";
import type { SignInProvider } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { browserConfig } from "@/lib/browser-config";
import type { CloudflareEnv } from "@/lib/env";
import { offeredProviders } from "@/lib/sign-in-providers";
import type { KeptSignOut } from "@/lib/unfinished-sign-out";
import { LoginForm } from "./login-form";
import { ProviderMark } from "./provider-mark";

// Reached only when it is drawn, or the build would put it into one file with the form, for everybody.
const UnfinishedSignOut = lazy(async () => ({ default: (await import("./unfinished-sign-out")).UnfinishedSignOut }));

// The colours Apple and Google each allow for their button.
const LOOKS: Readonly<Record<SignInProvider, string>> = {
  google: "border-google-edge bg-google text-on-google",
  apple: "border-apple bg-apple text-on-apple",
};

// The ways to sign in, for the home page and the sign-in page. Drawn on the server, which knows what is offered and draws the marks,
// so a first visit downloads no script for what makes them differ.
// `signOut` is for a member whose sign-out here could not be finished everywhere; its words and its script go to nobody else.
export function SignIn({ env, signOut }: { env: Partial<CloudflareEnv>; signOut: KeptSignOut }) {
  const unfinished =
    signOut === "none" ? null : (
      <Suspense>
        <UnfinishedSignOut words={signOut === "unfinished" ? copy.unfinishedSignOut : null} />
      </Suspense>
    );
  const offers = offeredProviders(env).map((provider) => ({
    provider,
    mark: <ProviderMark provider={provider} />,
    look: LOOKS[provider],
    label: copy.login.continue[provider],
    opening: copy.login.opening[provider],
  }));
  return <LoginForm offers={offers} siteKey={env.TURNSTILE_SITE_KEY ?? ""} supabase={browserConfig(env)} unfinished={unfinished} />;
}
