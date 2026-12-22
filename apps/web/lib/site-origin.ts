// The live site's one address, and the other names that lead to it. Everything that needs either reads it from here: link
// previews, the Worker's domains (cloudflare.config.ts), the redirect below and the production deploy. It imports nothing,
// because the Cloudflare command line reads it too, where the "@/" paths do not work.
export const SITE_ORIGIN = "https://ajinkyans.com";
export const SITE_HOST = new URL(SITE_ORIGIN).host;
export const ALIAS_HOSTS: readonly string[] = [`www.${SITE_HOST}`, "ajinkyans.in", "www.ajinkyans.in"];

/**
 * Sends a visitor who used another name, or plain http, to the same page at the site's own address, in one step. Any other
 * host is left alone, so a computer running the app keeps its own address. Only the path and query come from the request.
 */
export function canonicalRedirect(url: URL): Response | null {
  const plainHttp = url.host === SITE_HOST && url.protocol === "http:";
  if (!plainHttp && !ALIAS_HOSTS.includes(url.host)) return null;
  return new Response(null, {
    status: 308,
    headers: { Location: `${SITE_ORIGIN}${url.pathname}${url.search}`, "Referrer-Policy": "no-referrer" },
  });
}
