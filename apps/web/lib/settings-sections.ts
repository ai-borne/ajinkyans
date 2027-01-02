import { isAdmin } from "@ajinkyans/core";
import { copy, DISCLAIMER } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { MEMBER_PATHS } from "./member-nav";
import { PUBLIC_PATHS } from "./public-paths";

export type HelpLink = { id: "rules" | "privacy"; title: string; href: string };

type PlainId = "profile" | "appearance" | "emails" | "device-photos" | "blocked" | "family-links";
type Row<Id extends string> = { id: Id; title: string; href: string };

/** A section with a page of its own under /settings. */
export type SettingsPage =
  | { [Id in PlainId]: { kind: Id } & Row<Id> }[PlainId]
  | ({
      kind: "help";
      links: HelpLink[];
      contact: { label: string; address: string; href: string };
      // The independence notice, which every page that has a footer says there.
      notice: string;
    } & Row<"help">)
  | ({ kind: "account"; signOut: string } & Row<"account">);

export type SettingsSection = SettingsPage | ({ kind: "link" } & Row<"directory" | "review">);

/** The address of one section, for a link from elsewhere, such as an email. */
export const settingsHref = (id: SettingsPage["id"]): string => `${MEMBER_PATHS.settings}/${id}`;
const page = <Id extends SettingsPage["id"]>(id: Id, title: string) => ({ kind: id, id, title, href: settingsHref(id) });

// Every member has all of these.
const PAGES: readonly SettingsPage[] = [
  page("profile", copy.settings.profile),
  page("appearance", copy.settings.appearance),
  page("emails", copy.settings.emails.title),
  page("device-photos", copy.settings.devicePhotos.title),
  page("blocked", copy.block.listTitle),
  page("family-links", copy.shared.linksTitle),
  {
    ...page("help", copy.settings.help),
    links: [
      { id: "rules", title: copy.rules.title, href: PUBLIC_PATHS.rules },
      { id: "privacy", title: copy.privacy.title, href: PUBLIC_PATHS.privacy },
    ],
    contact: { label: copy.settings.contact, address: CONTACT_EMAIL, href: contactHref },
    notice: DISCLAIMER,
  },
  { ...page("account", copy.settings.account), signOut: copy.signOut },
];

/** The part of the signed-in member (lib/viewer.ts) that decides what they are shown. */
type Member = { profile: { role: string } | null; vouchingEnabled: boolean };

/**
 * What Settings holds, in order: the member's profile, the theme, their emails, the photographs kept on this device, the members they have
 * blocked, their own family links (Phase 11), the pages their role opens, help (the rules, privacy and contact), and last the
 * account with Sign out. The one source of the list, of each section's address and of which addresses exist. Presentation
 * only: /directory and /review check the member again on the server, and so do the family-link routes and the block rules.
 * There is no Admin section: the old whole-archive link can no longer be replaced.
 */
export function settingsSections({ profile, vouchingEnabled }: Member): SettingsSection[] {
  const places: SettingsSection[] = [];
  if (vouchingEnabled) places.push({ kind: "link", id: "directory", title: copy.nav.directory, href: "/directory" });
  if (isAdmin(profile?.role)) places.push({ kind: "link", id: "review", title: copy.nav.review, href: MEMBER_PATHS.review });
  return PAGES.flatMap((section) => (section.kind === "help" ? [...places, section] : [section]));
}

/** The section at /settings/<id>, or null when there is none: the server answers not-found then. */
export function settingsPage(id: string): SettingsPage | null {
  return PAGES.find((section) => section.id === id) ?? null;
}
