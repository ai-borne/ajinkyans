import { copy } from "@/content/copy";
import { uploadBatchPrefill } from "./upload-batch";

export type MemberTab = {
  id: "feed" | "batch" | "me";
  label: string;
  href: string;
  current: boolean;
};

// The shell's own addresses, named once. The header's bell and avatar use these too.
export const MEMBER_PATHS = {
  feed: "/archive",
  me: "/me",
  settings: "/settings",
  notifications: "/notifications",
  // Admins only; the page checks the role again on the server.
  review: "/review",
} as const;
const BATCH_PREFIX = "/batch";

const isUnder = (place: string, pathname: string): boolean => pathname === place || pathname.startsWith(`${place}/`);

/** Whether a Settings page is open, the list or any section: the header's avatar, the one way there, is lit then. */
export const inSettings = (pathname: string): boolean => isUnder(MEMBER_PATHS.settings, pathname);

// A tab is current on its own address, and Batch on any batch's address, so it stays lit while a member looks round.
const isCurrent = (id: MemberTab["id"], href: string, pathname: string): boolean =>
  id === "batch" ? isUnder(BATCH_PREFIX, pathname) : pathname === href;

/**
 * The member's three places: Feed, Batch and Me. The phone draws them in its bottom bar and a wide screen in its header,
 * from this one list. Members only, and never Settings, which the header's avatar opens, or the review, admin, directory or
 * notices pages, which stay in Settings or the header and behind the server's own gates. Feed keeps the /archive address so no old link breaks.
 * Batch is the member's own pass-out year; with no valid year it is left out.
 */
export function memberTabs(input: { member: boolean; passoutYear: number | null; pathname: string }): MemberTab[] {
  if (!input.member) return [];
  const year = uploadBatchPrefill(input.passoutYear == null ? null : String(input.passoutYear));
  const tab = (id: MemberTab["id"], label: string, href: string): MemberTab => ({
    id,
    label,
    href,
    current: isCurrent(id, href, input.pathname),
  });
  return [
    tab("feed", copy.nav.feed, MEMBER_PATHS.feed),
    ...(year == null ? [] : [tab("batch", copy.nav.batch, `${BATCH_PREFIX}/${year}`)]),
    tab("me", copy.nav.me, MEMBER_PATHS.me),
  ];
}
