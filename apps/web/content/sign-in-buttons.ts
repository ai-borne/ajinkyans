/**
 * What the sign-in buttons may have to say by themselves in the browser, apart from the words the server draws them with
 * (copy/login.ts), so that a first visit downloads these alone.
 */
export const signInButtons = {
  missingKeys: "Add Supabase keys before signing in",
  checkFailed: "The sign-in check failed. Try again.",
} as const;
