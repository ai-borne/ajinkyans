// How the server signs what it hands to a browser and later gets back (account-delete-progress.ts, photo-link.ts). Each use has
// an HMAC key of its own, derived from a server secret with HKDF and that use's name, so the secret itself is never the key and
// something signed for one purpose is never accepted for another.

export const HEX_64 = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();

export const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

export function fromHex(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(text.length / 2));
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(text.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

// The last few keys, so a page of photographs does not derive the same one for each. Only finished keys are kept: in a Worker a
// request must not wait for something another request began.
const MAX_KEPT = 4;
const kept = new Map<string, CryptoKey>();

async function signingKey(secret: string, purpose: string): Promise<CryptoKey> {
  if (!secret) throw new Error("secret");
  const name = JSON.stringify([purpose, secret]);
  const known = kept.get(name);
  if (known) return known;
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encoder.encode(purpose) },
    material,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign", "verify"],
  );
  if (kept.size >= MAX_KEPT) kept.clear();
  kept.set(name, key);
  return key;
}

/** The signature of a text, in hex. Throws without a secret. */
export async function signText(secret: string, purpose: string, text: string): Promise<string> {
  return toHex(await crypto.subtle.sign("HMAC", await signingKey(secret, purpose), encoder.encode(text)));
}

/** Whether this server signed that text for that purpose. The comparison is the platform's own, which takes the same time either way. */
export async function textSigned(secret: string, purpose: string, text: string, signature: string): Promise<boolean> {
  if (!secret || !HEX_64.test(signature)) return false;
  try {
    return await crypto.subtle.verify("HMAC", await signingKey(secret, purpose), fromHex(signature), encoder.encode(text));
  } catch {
    return false;
  }
}
