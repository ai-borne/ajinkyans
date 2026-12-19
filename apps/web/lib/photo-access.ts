import { isAdmin } from "@ajinkyans/core";

// Whether the photo page offers Remove. Only admins remove photographs; the database's own removal function decides again.
export function canDeletePhoto(role: string): boolean {
  return isAdmin(role);
}
