type Handler<Args extends unknown[]> = (request: Request, ...args: Args) => Promise<Response>;

// Every answer refuses to be framed by another site (so nobody can lay a page of their own over ours), to have its type
// guessed, and to have its links or plugins redirected. A route that sets one of these itself keeps its own value.
const ALWAYS: Readonly<Record<string, string>> = {
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};
// One year. Browsers ignore this header over http, and it must never be learnt from a computer's own address.
const HTTPS_ONLY: Readonly<Record<string, string>> = { "strict-transport-security": "max-age=31536000" };

export function withSecurityHeaders<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return async (request, ...args) => {
    const response = await handler(request, ...args);
    const secure = new URL(request.url).protocol === "https:";
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries({ ...ALWAYS, ...(secure ? HTTPS_ONLY : {}) })) {
      if (!headers.has(name)) headers.set(name, value);
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
