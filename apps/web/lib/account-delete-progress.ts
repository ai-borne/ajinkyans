import { photoIdPattern } from "@ajinkyans/core";

// Account deletion runs in rounds (lib/account-delete.ts): each deletes a few photographs' files, then the server hands
// the browser this token to ask for the next round. Only the first round passes Turnstile, so the token is what proves a
// later round continues one that did. It is signed by the server, bound to the member, and short-lived. It says where
// the last round stopped (the last photograph id whose files are gone) and a digest of every id up to there, so the next
// round can tell whether a photograph was added behind the cursor in between, and start over if so. A changed, stale,
// foreign or missing token is nothing, never an error.

/** How long a round's token lasts. A round takes seconds; the browser asks for the next one at once. */
export const PROGRESS_LIFETIME_MS = 10 * 60 * 1000;

export type Progress = { after: string; done: string };

const HEX_64 = /^[0-9a-f]{64}$/;
const WHOLE = /^\d{1,15}$/;
// The derived key is only ever used for this, so a token can never be mistaken for anything else the server signs.
const PURPOSE = "ajinkyans account deletion progress v1";
const encoder = new TextEncoder();

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

function fromHex(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(text.length / 2));
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(text.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

// An HMAC key of its own, derived from the server's secret with HKDF and this purpose, so the secret is never the key.
async function signingKey(secret: string): Promise<CryptoKey> {
  if (!secret) throw new Error("secret");
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encoder.encode(PURPOSE) },
    material,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign", "verify"],
  );
}

const message = (userId: string, after: string, done: string, expires: string) =>
  encoder.encode([PURPOSE, userId, after, done, expires].join("|"));

/** A digest of the ids whose files are already gone, in their order. */
export async function doneDigest(ids: readonly string[]): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(JSON.stringify(ids))));
}

/** The token for the next round. Throws without a secret. */
export async function signProgress(secret: string, userId: string, progress: Progress, now: number): Promise<string> {
  const expires = String(now + PROGRESS_LIFETIME_MS);
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), message(userId, progress.after, progress.done, expires));
  return [progress.after, progress.done, expires, hex(signature)].join(".");
}

/** What a token says, if this server signed it for this member and it is still fresh; otherwise null. */
export async function readProgress(secret: string, userId: string, token: unknown, now: number): Promise<Progress | null> {
  if (!secret || typeof token !== "string" || token.length > 400) return null;
  const [after, done, expires, signature, ...rest] = token.split(".");
  if (rest.length > 0 || !after || !done || !expires || !signature) return null;
  if (!photoIdPattern.test(after) || !HEX_64.test(done) || !WHOLE.test(expires) || !HEX_64.test(signature)) return null;
  const end = Number(expires);
  if (end <= now || end > now + PROGRESS_LIFETIME_MS) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", await signingKey(secret), fromHex(signature), message(userId, after, done, expires));
    return valid ? { after, done } : null;
  } catch {
    return null;
  }
}
