import { isAdmin } from "@ajinkyans/core";
import { copy, DISCLAIMER } from "@/content/copy";
import { CONTACT_EMAIL, contactHref } from "@/content/contact";
import { MEMBER_PATHS } from "./member-nav";
import { PUBLIC_PATHS } from "./public-paths";

export type HelpLink = { id: "rules" | "privacy"; title: string; href: string };

export type SettingsSection =
  | { kind: "profile"; id: "profile"; title: string }
  | { kind: "appearance"; id: "appearance"; title: string }
  | { kind: "device-photos"; id: "device-photos"; title: string }
  | { kind: "blocked"; id: "blocked"; title: string }
  | { kind: "family-links"; id: "family-links"; title: string }
  | { kind: "link"; id: "directory" | "review"; title: string; href: string }
  | {
      kind: "help";
      id: "help";
      title: string;
      links: HelpLink[];
      contact: { label: string; address: string; href: string };
      // The independence notice, which every page that has a footer says there.
      notice: string;
    }
  | { kind: "account"; id: "account"; title: string; signOut: string };

function link(id: "directory" | "review", title: string, href: string): SettingsSection {
  return { kind: "link", id, title, href };
}

const help: SettingsSection = {
  kind: "help",
  id: "help",
  title: copy.settings.help,
  links: [
    { id: "rules", title: copy.rules.title, href: PUBLIC_PATHS.rules },
    { id: "privacy", title: copy.privacy.title, href: PUBLIC_PATHS.privacy },
  ],
  contact: { label: copy.settings.contact, address: CONTACT_EMAIL, href: contactHref },
  notice: DISCLAIMER,
};

/**
 * What the Settings tab holds, in order: the member's profile, the theme, the photographs kept on this device, the members they have blocked, their own
 * family links (Phase 11), the pages their role opens, the rules, privacy and contact, and last the account with Sign
 * out. Presentation only: /directory and /review check the member again on the server, and so do the family-link
 * routes and the block rules. There is no Admin section: the old whole-archive link can no longer be replaced.
 */
export function settingsSections(input: { role: string; vouchingEnabled: boolean }): SettingsSection[] {
  const admin = isAdmin(input.role);
  const places: SettingsSection[] = [];
  if (input.vouchingEnabled) places.push(link("directory", copy.nav.directory, "/directory"));
  if (admin) places.push(link("review", copy.nav.review, MEMBER_PATHS.review));
  return [
    { kind: "profile", id: "profile", title: copy.settings.profile },
    { kind: "appearance", id: "appearance", title: copy.settings.appearance },
    { kind: "device-photos", id: "device-photos", title: copy.settings.devicePhotos.title },
    { kind: "blocked", id: "blocked", title: copy.block.listTitle },
    { kind: "family-links", id: "family-links", title: copy.shared.linksTitle },
    ...places,
    help,
    { kind: "account", id: "account", title: copy.settings.account, signOut: copy.signOut },
  ];
}

type SettingsLink = Extract<SettingsSection, { kind: "link" }>;

export type SettingsBlock =
  | Exclude<SettingsSection, SettingsLink>
  | { kind: "places"; id: "places"; title: string; links: SettingsLink[] };

/** What the Settings page draws: the sections in order, with the role's pages gathered into one named list. */
export function settingsBlocks(input: Parameters<typeof settingsSections>[0]): SettingsBlock[] {
  const blocks: SettingsBlock[] = [];
  for (const section of settingsSections(input)) {
    if (section.kind !== "link") {
      blocks.push(section);
      continue;
    }
    const last = blocks.at(-1);
    if (last?.kind === "places") last.links.push(section);
    else blocks.push({ kind: "places", id: "places", title: copy.settings.places, links: [section] });
  }
  return blocks;
}
