import { signInButtons } from "../sign-in-buttons.ts";

export const login = {
  title: "Sign in",
  lede: "Choose how to sign in.",
  expired: "Sign-in check expired. Try again.",
  // The same sentence whatever went wrong, so it never says whether somebody is a member.
  failed: "That sign-in did not finish. If you joined another way before, sign in that way, then connect this one in Settings.",
  // Worded for each way to sign in (SIGN_IN_PROVIDERS in @ajinkyans/core), with titles Apple and Google allow on their buttons.
  continue: { google: "Continue with Google", apple: "Continue with Apple" },
  opening: { google: "Opening Google…", apple: "Opening Apple…" },
  ...signInButtons,
} as const;
