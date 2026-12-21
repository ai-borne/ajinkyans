import { enterPath, type MemberViewer } from "./member-route";

// The page a member lands on when no link names one. It stays as an alias, since old links and bookmarks point at it.
const ENTRY = "/enter";
const SAME_SITE = "https://same-site.invalid";

// Where the sign-in link asked to go, kept only if it is a page on this site. Anything that could leave the site, even
// after the browser decodes it or reads a backslash as a slash, becomes the default.
export function callbackNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return ENTRY;
  if (raw.includes("\\") || [...raw].some((char) => char.charCodeAt(0) < 32)) return ENTRY;
  try {
    const decoded = decodeURIComponent(raw);
    if (decoded.startsWith("//") || decoded.includes("\\")) return ENTRY;
    if (new URL(raw, SAME_SITE).origin !== SAME_SITE) return ENTRY;
  } catch {
    return ENTRY;
  }
  return raw;
}

// The entry alias only decides where a member goes next, so a member whose profile is already in view goes there at once,
// without the extra stop. When no profile can be seen, the alias stays: it decides again, with the whole page.
export function callbackTarget(next: string, viewer: MemberViewer | null): string {
  if (next === ENTRY && viewer?.userId && viewer.profile) return enterPath(viewer);
  return next;
}
