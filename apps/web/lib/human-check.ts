import type { DELETE_ACCOUNT_ACTION } from "./account-delete-request";
import { webHumanCheck } from "./human-check-web";

/** What a member is about to do. The server takes a proof only for the purpose it was made for. */
export type HumanCheckPurpose = "login" | "vouch" | "upload" | typeof DELETE_ACCOUNT_ACTION;

export type HumanCheckOptions = {
  siteKey: string;
  action: HumanCheckPurpose;
  /** With what proves it, for the server to verify. Empty when the check failed or its proof has expired. */
  onToken: (token: string) => void;
  /** Whether it begins as it is drawn, which it does unless said, or waits for `execute`. */
  execution?: "render" | "execute";
  appearance?: "always" | "execute" | "interaction-only";
};

export type HumanCheckWidget = { execute: () => void; reset: () => void };

/**
 * Proving that a person is there, before what a machine could do a thousand times. The website's version is Cloudflare's Turnstile, in
 * lib/human-check-web.ts. An Android or iPhone app adds its own behind the same shape, on Play Integrity or App Attest, which have
 * nothing to draw. Its proof is verified on the server (lib/turnstile.ts), whatever the device says.
 */
export type HumanCheck = {
  /** Gets it ready. Refuses when it cannot be had now, and may be asked again. */
  load: () => Promise<{ draw: (place: HTMLElement, options: HumanCheckOptions) => HumanCheckWidget & { remove: () => void } }>;
};

/** The check of the device this runs on. The one line an app changes. */
export const deviceHumanCheck: () => HumanCheck = webHumanCheck;
