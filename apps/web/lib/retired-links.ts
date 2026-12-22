// The old whole-archive family link (/g/<token>, shown at /glance) is retired. Whoever opens one is sent to a page that
// says so. The token leaves the address bar, nothing is read or checked (so there is no way in to guess at), and the old
// family cookie is removed. Old batch-less share links (/s/<token>) need nothing here: the database no longer opens them.
export const RETIRED_LINK_PREFIXES = ["/g", "/glance"] as const;
export const RETIRED_LINK_PAGE = "/link-ended";
const RETIRED_COOKIE = "aj_glance";

export function retiredLinkResponse(url: URL): Response | null {
  const retired = RETIRED_LINK_PREFIXES.some((prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`));
  if (!retired) return null;
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return new Response(null, {
    status: 307,
    headers: {
      Location: new URL(RETIRED_LINK_PAGE, url.origin).toString(),
      "Set-Cookie": `${RETIRED_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, noimageindex, noarchive",
    },
  });
}
