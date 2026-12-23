import { createHash } from "node:crypto";
import { themeInitScript } from "./theme-script.ts";

// The content policy: the one list of what a page may run, load, frame and connect to. worker.ts puts it on every request
// and answer (lib/security-headers.ts). For now the browser only reports what the full policy would stop; the part in
// ENFORCED is enforced already.

const SELF = "'self'";
const NONE = "'none'";
// Cloudflare's bot check, which runs a script and draws a frame, and its visitor counter, which reports to this site's own address.
const BOT_CHECK = "https://challenges.cloudflare.com";
const VISITOR_COUNTER = "https://static.cloudflareinsights.com";

export const FULL_HEADER = "content-security-policy-report-only";
export const ENFORCED_HEADER = "content-security-policy";
const CODE_BYTES = 16;

type Rules = Readonly<Record<string, readonly string[]>>;

const ENFORCED: Rules = { "frame-ancestors": [NONE], "base-uri": [SELF], "object-src": [NONE] };

// The theme script's text is fixed, so its fingerprint is worked out once.
const themeFingerprint = `'sha256-${createHash("sha256").update(themeInitScript).digest("base64")}'`;

const written = (rules: Rules) =>
  Object.entries(rules)
    .map(([name, sources]) => [name, ...sources].join(" "))
    .join("; ");

// Only the origin of a web address is ever used, so nothing else in a setting can reach the policy.
function originOf(address: string | undefined): string[] {
  if (!address || !URL.canParse(address)) return [];
  const { protocol, origin } = new URL(address);
  return protocol === "https:" || protocol === "http:" ? [origin] : [];
}

export const ENFORCED_POLICY = written(ENFORCED);

/** A code no one can guess, made for one request and never used again. */
export function newScriptCode(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(CODE_BYTES))));
}

export function contentPolicy({ code, supabaseUrl }: { code: string; supabaseUrl: string | undefined }): string {
  return written({
    ...ENFORCED,
    "default-src": [SELF],
    "script-src": [SELF, `'nonce-${code}'`, themeFingerprint, BOT_CHECK, VISITOR_COUNTER],
    // Inline styles stay allowed: the viewer, the progress bar and the toasts set them as they move.
    "style-src": [SELF, "'unsafe-inline'"],
    // blob: is a chosen photograph's preview, which never leaves the member's browser.
    "img-src": [SELF, "blob:"],
    "connect-src": [SELF, ...originOf(supabaseUrl)],
    "frame-src": [BOT_CHECK],
    "form-action": [SELF],
  });
}

/** The request the framework sees: it reads the code for its own scripts from our policy, and nothing the visitor sent. */
export function askWithPolicy(request: Request, policy: string): Request {
  const headers = new Headers(request.headers);
  headers.delete(ENFORCED_HEADER);
  headers.set(FULL_HEADER, policy);
  return new Request(request, { headers });
}
