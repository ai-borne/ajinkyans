import { ENFORCED_HEADER, ENFORCED_POLICY, FULL_HEADER, askWithPolicy, contentPolicy, newScriptCode } from "./content-policy.ts";
import { leaveUncounted } from "./visitor-counter.ts";

type Handler<Args extends unknown[]> = (request: Request, ...args: Args) => Promise<Response>;

// Every answer refuses to be framed by another site (so nobody can lay a page of their own over ours), to have its type
// guessed, to have its links or plugins redirected, and to be shown inside another site's page. It turns off the camera, the
// microphone and location, which the app never asks for, and tells another site only our address, not the page. A route that
// sets one of these itself keeps its own value.
const ALWAYS: Readonly<Record<string, string>> = {
  [ENFORCED_HEADER]: ENFORCED_POLICY,
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};
// One year. Browsers ignore this header over http, and it must never be learnt from a computer's own address.
const HTTPS_ONLY: Readonly<Record<string, string>> = { "strict-transport-security": "max-age=31536000" };

const isPage = (headers: Headers) => headers.get("content-type")?.startsWith("text/html") ?? false;

export function withSecurityHeaders<Args extends unknown[]>(
  handler: Handler<Args>,
  options: { supabaseUrl?: string } = {},
): Handler<Args> {
  return async (request, ...args) => {
    const policy = contentPolicy({ code: newScriptCode(), supabaseUrl: options.supabaseUrl });
    const response = await handler(askWithPolicy(request, policy), ...args);
    const { protocol, pathname } = new URL(request.url);
    const headers = new Headers(response.headers);
    // The full policy is about what a page runs and loads, so only a page carries it.
    const page = isPage(headers);
    const wanted = {
      ...ALWAYS,
      ...(page ? { [FULL_HEADER]: policy } : {}),
      ...(protocol === "https:" ? HTTPS_ONLY : {}),
    };
    for (const [name, value] of Object.entries(wanted)) {
      if (!headers.has(name)) headers.set(name, value);
    }
    if (page) leaveUncounted(headers, pathname, response.status);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
