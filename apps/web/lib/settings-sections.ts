import { copy } from "@/content/copy";
import { canReleaseHeld } from "./captain-review";

export type SettingsSection =
  | { kind: "profile"; id: "profile"; title: string }
  | { kind: "appearance"; id: "appearance"; title: string }
  | { kind: "admin"; id: "admin"; title: string }
  | { kind: "link"; id: "directory" | "review" | "captains"; title: string; href: string }
  | { kind: "account"; id: "account"; title: string; signOut: string };

function link(id: "directory" | "review" | "captains", title: string, href: string): SettingsSection {
  return { kind: "link", id, title, href };
}

/**
 * What the Settings tab holds, in order: the member's profile, the theme, the pages their role opens, for an admin the
 * Admin section (replacing the family link), and last the account with Sign out. Presentation only: /directory, /review
 * and /admin check the member again on the server, and so does the family link's replace route.
 * Phase 4 removes Captains and the captain part of Review.
 */
export function settingsSections(input: { role: string; vouchingEnabled: boolean; captainReview: boolean }): SettingsSection[] {
  const places: SettingsSection[] = [];
  if (input.vouchingEnabled) places.push(link("directory", copy.nav.directory, "/directory"));
  if (canReleaseHeld(input.role, input.captainReview)) places.push(link("review", copy.nav.review, "/review"));
  if (input.role === "admin") places.push(link("captains", copy.nav.captains, "/admin"));
  return [
    { kind: "profile", id: "profile", title: copy.settings.profile },
    { kind: "appearance", id: "appearance", title: copy.settings.appearance },
    ...places,
    ...(input.role === "admin" ? [{ kind: "admin", id: "admin", title: copy.settings.admin } satisfies SettingsSection] : []),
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
