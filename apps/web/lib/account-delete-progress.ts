import { PROGRESS_TOKEN_MAX, photoIdPattern } from "@ajinkyans/core";
import { HEX_64, signText, textSigned, toHex } from "./signing-key";

// Account deletion runs in rounds (lib/account-delete.ts): each deletes a few photographs' files, then the server hands
// the browser this token to ask for the next round. Only the first round passes Turnstile, so the token is what proves a
// later round continues one that did. It is signed by the server, bound to the member, and short-lived. It says where
// the last round stopped (the last photograph id whose files are gone) and a digest of every id up to there, so the next
// round can tell whether a photograph was added behind the cursor in between, and start over if so. A changed, stale,
// foreign or missing token is nothing, never an error.

/** How long a round's token lasts. A round takes seconds; the browser asks for the next one at once. */
export const PROGRESS_LIFETIME_MS = 10 * 60 * 1000;

export type Progress = { after: string; done: string };

const WHOLE = /^\d{1,15}$/;
// The derived key is only ever used for this, so a token can never be mistaken for anything else the server signs.
const PURPOSE = "ajinkyans account deletion progress v1";
const encoder = new TextEncoder();

const message = (userId: string, after: string, done: string, expires: string) =>
  [PURPOSE, userId, after, done, expires].join("|");

/** A digest of the ids whose files are already gone, in their order. */
export async function doneDigest(ids: readonly string[]): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify(ids))));
}

/** The token for the next round. Throws without a secret. */
export async function signProgress(secret: string, userId: string, progress: Progress, now: number): Promise<string> {
  const expires = String(now + PROGRESS_LIFETIME_MS);
  const signature = await signText(secret, PURPOSE, message(userId, progress.after, progress.done, expires));
  return [progress.after, progress.done, expires, signature].join(".");
}

/** What a token says, if this server signed it for this member and it is still fresh; otherwise null. */
export async function readProgress(secret: string, userId: string, token: unknown, now: number): Promise<Progress | null> {
  if (!secret || typeof token !== "string" || token.length > PROGRESS_TOKEN_MAX) return null;
  const [after, done, expires, signature, ...rest] = token.split(".");
  if (rest.length > 0 || !after || !done || !expires || !signature) return null;
  if (!photoIdPattern.test(after) || !HEX_64.test(done) || !WHOLE.test(expires) || !HEX_64.test(signature)) return null;
  const end = Number(expires);
  if (end <= now || end > now + PROGRESS_LIFETIME_MS) return null;
  return (await textSigned(secret, PURPOSE, message(userId, after, done, expires), signature)) ? { after, done } : null;
}
