import { copy } from "@/content/copy";
import { placeholderTone, type PlaceholderTone } from "./photo-placeholder";

export type Avatar = { initials: string; tone: PlaceholderTone };

// The first letter of a word, whole even when it is outside A to Z, in capitals.
const firstLetter = (word: string) => (Array.from(word)[0] ?? "").toLocaleUpperCase("en");

// "Ravi Kumar Patil" gives "RP", "Ravi" gives "R", and a blank name the fallback from the content file.
export function avatarInitials(username: string): string {
  const words = username.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (first === undefined) return copy.nav.avatarFallback;
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return firstLetter(first) + (last === undefined ? "" : firstLetter(last));
}

/**
 * The member's avatar: their initials on a soft tone chosen from their id, so it never changes. It is drawn from the
 * username and the id alone. No photograph and no outside image is loaded, so nothing tells another site who is
 * looking, and nothing private is read.
 */
export function avatar(member: { id: string; username: string }): Avatar {
  return { initials: avatarInitials(member.username), tone: placeholderTone(member.id) };
}
