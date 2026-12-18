import { copy } from "@/content/copy";
import { canReleaseHeld } from "./captain-review";
import { uploadBatchPrefill } from "./upload-batch";

export type MemberNavLink = {
  kind: "link";
  id: "add" | "directory" | "notices" | "profile" | "review" | "captains";
  label: string;
  href: string;
  current: boolean;
};

export type MemberNavItem =
  | MemberNavLink
  | {
      kind: "sign-out";
      id: "sign-out";
      label: string;
    };

export type MemberNav = {
  add: MemberNavLink;
  menu: MemberNavItem[];
};

const HREF = {
  add: "/upload",
  directory: "/directory",
  notices: "/notifications",
  profile: "/me",
  review: "/review",
  captains: "/admin",
} as const;

function link(id: MemberNavLink["id"], label: string, href: string, pathname: string): MemberNavLink {
  return { kind: "link", id, label, href, current: pathname === href };
}

/** Presentation only. Review and admin stay behind the server route gates. */
export function memberNav(input: {
  role: string;
  vouchingEnabled: boolean;
  unread: number;
  pathname: string;
  captainReview: boolean;
}): MemberNav {
  const menu: MemberNavItem[] = [];
  if (input.vouchingEnabled) menu.push(link("directory", copy.nav.directory, HREF.directory, input.pathname));
  if (input.unread > 0) menu.push(link("notices", copy.nav.noticesCount(input.unread), HREF.notices, input.pathname));
  menu.push(link("profile", copy.nav.profile, HREF.profile, input.pathname));
  if (canReleaseHeld(input.role, input.captainReview)) {
    menu.push(link("review", copy.nav.review, HREF.review, input.pathname));
  }
  if (input.role === "admin") menu.push(link("captains", copy.nav.captains, HREF.captains, input.pathname));
  menu.push({ kind: "sign-out", id: "sign-out", label: copy.signOut });
  return { add: link("add", copy.nav.add, HREF.add, input.pathname), menu };
}

export type MemberTab = {
  id: "archive" | "add" | "batch" | "me";
  label: string;
  href: string;
  current: boolean;
};

/**
 * The phone's bottom tabs: Archive, Add, Batch, Me. Members only, and never the review or admin links, which stay in
 * the menu and behind the server's own gates. Batch is the member's own pass-out year; with no valid year it is left out.
 */
export function memberTabs(input: { member: boolean; passoutYear: number | null; pathname: string }): MemberTab[] {
  if (!input.member) return [];
  const year = uploadBatchPrefill(input.passoutYear == null ? null : String(input.passoutYear));
  const tab = (id: MemberTab["id"], label: string, href: string): MemberTab => ({
    id,
    label,
    href,
    current: input.pathname === href,
  });
  return [
    tab("archive", copy.nav.archive, "/archive"),
    tab("add", copy.nav.add, HREF.add),
    ...(year == null ? [] : [tab("batch", copy.nav.batch, `/batch/${year}`)]),
    tab("me", copy.nav.me, HREF.profile),
  ];
}
