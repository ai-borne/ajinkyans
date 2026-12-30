// A text that a browser keeps for this server and cannot read: AES-GCM, with a key of its own for each use, derived from a server secret
// with HKDF, as lib/signing-key.ts does for what is only signed. One that was changed, or sealed for another use, opens as nothing.

const IV_BYTES = 12;
const encoder = new TextEncoder();

async function sealingKey(secret: string, purpose: string): Promise<CryptoKey> {
  if (!secret) throw new Error("secret");
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  const how = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encoder.encode(purpose) };
  return crypto.subtle.deriveKey(how, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** The sealed text, in letters a cookie may hold. Throws without a secret. */
export async function seal(secret: string, purpose: string, text: string): Promise<string> {
  const key = await sealingKey(secret, purpose);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(text)));
  return btoa(String.fromCharCode(...iv, ...sealed)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** The text, or null when this server did not seal it for this purpose. */
export async function openSealed(secret: string, purpose: string, sealed: string | undefined): Promise<string | null> {
  if (!secret || !sealed) return null;
  try {
    const bytes = Uint8Array.from(atob(sealed.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
    const open = { name: "AES-GCM", iv: bytes.slice(0, IV_BYTES) };
    return new TextDecoder().decode(await crypto.subtle.decrypt(open, await sealingKey(secret, purpose), bytes.slice(IV_BYTES)));
  } catch {
    return null;
  }
}
