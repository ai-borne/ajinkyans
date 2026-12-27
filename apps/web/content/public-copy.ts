import { turnstile } from "./copy/turnstile.ts";
import { signInButtons } from "./sign-in-buttons.ts";

// The words the public pages' own buttons need in the browser. Importing these instead of "@/content/copy" keeps every
// other screen's words out of the first visit's download.
export const copy = { login: signInButtons, turnstile } as const;
