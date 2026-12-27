import { SIGN_IN_PROVIDERS, type SignInProvider } from "@ajinkyans/core";

type Switches = { APPLE_SIGN_IN?: string };

/** Apple's button is shown only while this setting of the Worker says "on" (docs/runbooks/security-settings.md: switching it off). */
export const appleOffered = (env: Switches): boolean => env.APPLE_SIGN_IN === "on";

/** The ways to sign in that a page offers, in the shared list's order. */
export const offeredProviders = (env: Switches): SignInProvider[] => SIGN_IN_PROVIDERS.filter((provider) => provider !== "apple" || appleOffered(env));
