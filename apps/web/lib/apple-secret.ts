// Apple's web secret as a deploy checks it (lib/production-deploy.ts). It is made from Apple's key for at most six months, and once it
// has run out nobody can sign in with Apple. It imports nothing, as the Cloudflare command line reads this too. No message holds it.

/** Our website's id at Apple. Public: it is in the address of Apple's own page. */
export const APPLE_CLIENT_ID = "com.ajinkyans.app.web";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Renewed once fewer days than this are left. */
export const RENEW_WITHIN_DAYS = 45;

function claimsOf(secret: string): { sub?: unknown; exp?: unknown } | null {
  try {
    const claims: unknown = JSON.parse(Buffer.from(secret.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof claims === "object" ? claims : null;
  } catch {
    return null;
  }
}

/** The day it stops working, or what is wrong with it. */
export function appleSecretEnds(secret: string, now: number): { ends: string; daysLeft: number } | { problem: string } {
  const claims = secret.split(".").length === 3 ? claimsOf(secret) : null;
  if (typeof claims?.exp !== "number") return { problem: "is not the secret that Supabase's tool makes from Apple's key" };
  if (claims.sub !== APPLE_CLIENT_ID) return { problem: `is not for ${APPLE_CLIENT_ID}` };
  const ends = claims.exp * 1000;
  if (ends <= now) return { problem: "has run out. Make a new one from Apple's key" };
  return { ends: new Date(ends).toISOString().slice(0, 10), daysLeft: Math.floor((ends - now) / DAY_MS) };
}
