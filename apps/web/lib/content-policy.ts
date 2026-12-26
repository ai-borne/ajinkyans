import { createHash } from "node:crypto";
import { BOT_CHECK } from "./bot-check.ts";
import { themeInitScript } from "./theme-script.ts";

// The content policy: the one list of what a page may run, load, frame and connect to. worker.ts puts it on every request
// and page (lib/security-headers.ts).

export type PolicyMode = "watching" | "enforced";
// The one setting. "enforced": the browser stops whatever the policy does not allow. "watching": it only reports it. To undo
// enforcing, change this line and deploy; the tests follow it.
export const POLICY_MODE: PolicyMode = "enforced";
const HEADERS: Readonly<Record<PolicyMode, string>> = {
  enforced: "content-security-policy",
  watching: "content-security-policy-report-only",
};
export const policyHeader = (mode: PolicyMode = POLICY_MODE): string => HEADERS[mode];

const SELF = "'self'";
const NONE = "'none'";
// Beside Cloudflare's bot check, which runs a script and draws a frame, its visitor counter reports to this site's own address.
const VISITOR_COUNTER = "https://static.cloudflareinsights.com";

// React rebuilds the server's error traces with eval on the development server, and never in a build.
const REACT_DEV_CHECKS = "'unsafe-eval'";
const CODE_BYTES = 16;

type Rules = Readonly<Record<string, readonly string[]>>;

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

/** A code no one can guess, made for one request and never used again. */
export function newScriptCode(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(CODE_BYTES))));
}

type PolicyFacts = { code: string; supabaseUrl: string | undefined; devServer?: boolean };

export function contentPolicy({ code, supabaseUrl, devServer = false }: PolicyFacts): string {
  return written({
    "frame-ancestors": [NONE],
    "base-uri": [SELF],
    "object-src": [NONE],
    "default-src": [SELF],
    "script-src": [SELF, `'nonce-${code}'`, themeFingerprint, BOT_CHECK, VISITOR_COUNTER, ...(devServer ? [REACT_DEV_CHECKS] : [])],
    // Inline styles stay allowed: the viewer, the progress bar and the toasts set them as they move.
    "style-src": [SELF, "'unsafe-inline'"],
    // blob: is a chosen photograph's preview, which never leaves the member's browser.
    "img-src": [SELF, "blob:"],
    "connect-src": [SELF, ...originOf(supabaseUrl)],
    "frame-src": [BOT_CHECK],
    "form-action": [SELF],
  });
}

/**
 * For a worker that a page starts, which goes by the policy its own script came with and not by the page's. The one there is opens a HEIC
 * (lib/heic-worker.ts). It may run the decoder, which is WebAssembly, and has no network, no other site and no eval. No page is given this.
 */
export const WORKER_POLICY = written({ "default-src": [NONE], "script-src": [SELF, "'wasm-unsafe-eval'"] });

/** The request the framework sees: it reads the code for its own scripts from our policy, whichever the mode, and nothing the visitor sent. */
export function askWithPolicy(request: Request, policy: string): Request {
  const headers = new Headers(request.headers);
  headers.delete(HEADERS.watching);
  headers.set(HEADERS.enforced, policy);
  return new Request(request, { headers });
}
