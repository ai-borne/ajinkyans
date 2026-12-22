// A computer's own names for itself. The app answers to these only in development.
const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

function localOrigin(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const { hostname, origin } = new URL(address);
  return LOCAL_HOSTS.includes(hostname) ? origin : null;
}

/**
 * The address this site's own links start with (family links, and links in emails): the configured one. The request's
 * is used only when none is configured, or when both are this computer, where the app may run at another port than the
 * configured one and the page would refuse to share a link to it. So a request can never choose a live site's address.
 */
export function siteAddress(requestUrl: string, configured: string | undefined): string {
  if (!configured) return new URL(requestUrl).origin;
  const local = localOrigin(configured) ? localOrigin(requestUrl) : null;
  return local ?? configured.replace(/\/$/, "");
}
