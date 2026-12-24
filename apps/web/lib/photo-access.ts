import { isAdmin } from "@ajinkyans/core";

// Whether the photo page offers Remove. Only admins remove photographs; the database's own removal function decides again.
export function canDeletePhoto(role: string): boolean {
  return isAdmin(role);
}

/**
 * Whether the viewer offers to remove the whole post: to the member who added it, and to an admin when it holds more than the one
 * photograph they can already remove. The database's own removal function decides again.
 */
export function canRemovePost({ own, admin, count }: { own: boolean; admin: boolean; count: number }): boolean {
  return admin ? count > 1 : own;
}
