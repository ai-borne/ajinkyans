// The one token recipe for every family link: the whole-archive link (glance-token.ts) and the share links of Phase 10.
// A token is an HMAC-SHA-256 of a subject under the server's secret: 256 bits, written as 43 URL-safe characters. The
// server can derive it again to show a member their link; the database stores only its SHA-256 hash.
export const SHARE_TOKEN_BYTES = 32;
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const SHARE_HASH_PATTERN = /^[0-9a-f]{64}$/;

const LINK_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// A share link's subject starts with this word, which no glance subject (a member id, then "|") can, so a share token
// can never equal a glance token.
const SHARE_SUBJECT_PREFIX = "share|";

function encodeToken(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function hashShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares every character. A mismatch does not return early. */
export function shareHashesMatch(stored: string, presented: string): boolean {
  const length = Math.max(stored.length, presented.length);
  let diff = stored.length ^ presented.length;
  for (let index = 0; index < length; index += 1) {
    const left = index < stored.length ? stored.charCodeAt(index) : 0;
    const right = index < presented.length ? presented.charCodeAt(index) : 0;
    diff |= left ^ right;
  }
  return diff === 0;
}

export async function deriveSubjectToken(secret: string, subject: string): Promise<string> {
  if (!secret) throw new Error("token secret");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(subject)));
  if (signed.byteLength !== SHARE_TOKEN_BYTES) throw new Error("token length");
  return encodeToken(signed);
}

// The token for one share link, from its id alone, and the hash the database keeps.
export async function issueShareToken(input: { secret: string; linkId: string }): Promise<{ token: string; hash: string }> {
  if (!LINK_ID_PATTERN.test(input.linkId)) throw new Error("share link id");
  const token = await deriveSubjectToken(input.secret, `${SHARE_SUBJECT_PREFIX}${input.linkId}`);
  return { token, hash: await hashShareToken(token) };
}

export async function shareTokenMatches(storedHash: string, token: string): Promise<boolean> {
  return shareHashesMatch(storedHash, await hashShareToken(token));
}
