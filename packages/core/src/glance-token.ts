export const GLANCE_TOKEN_BYTES = 32;

export type GlanceRecord = {
  hash: string;
  createdBy: string;
  rotatedAt: string | null;
};

function encodeToken(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function hashGlanceToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares every character. A mismatch does not return early. */
export function glanceHashesMatch(stored: string, presented: string): boolean {
  const length = Math.max(stored.length, presented.length);
  let diff = stored.length ^ presented.length;
  for (let index = 0; index < length; index += 1) {
    const left = index < stored.length ? stored.charCodeAt(index) : 0;
    const right = index < presented.length ? presented.charCodeAt(index) : 0;
    diff |= left ^ right;
  }
  return diff === 0;
}

async function deriveGlanceToken(secret: string, createdBy: string, rotatedAt: string | null): Promise<string> {
  if (!secret) throw new Error("glance secret");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${createdBy}|${rotatedAt ?? ""}`)),
  );
  if (signed.byteLength !== GLANCE_TOKEN_BYTES) throw new Error("glance token");
  return encodeToken(signed);
}

export async function issueGlanceToken(input: {
  secret: string;
  createdBy: string;
  rotatedAt: string | null;
}): Promise<{ token: string; record: GlanceRecord }> {
  const token = await deriveGlanceToken(input.secret, input.createdBy, input.rotatedAt);
  return {
    token,
    record: {
      hash: await hashGlanceToken(token),
      createdBy: input.createdBy,
      rotatedAt: input.rotatedAt,
    },
  };
}

export function rotateGlanceToken(
  record: GlanceRecord,
  input: { secret: string; rotatedAt: string },
): Promise<{ token: string; record: GlanceRecord }> {
  return issueGlanceToken({ secret: input.secret, createdBy: record.createdBy, rotatedAt: input.rotatedAt });
}

export async function glanceTokenMatches(storedHash: string, token: string): Promise<boolean> {
  return glanceHashesMatch(storedHash, await hashGlanceToken(token));
}
