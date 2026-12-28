import { readVouchingEnabled } from "./access";
import { profileRoles, type Profile } from "./database";
import type { CoreClient } from "./queries";
import { saysSessionEnded } from "./database-refusals";

// What a signed-in member's every page needs, read in one call: their own profile (none until they make one), whether
// vouching is on, and how many unread notices of the kinds the bell shows they have.
export type ViewerContext = { profile: Profile | null; vouchingEnabled: boolean; unread: number };

const failed: ViewerContext = { profile: null, vouchingEnabled: true, unread: 0 };
const STATUSES: readonly unknown[] = ["pending", "vouched"];

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/**
 * A profile row as the database sends it inside viewer_context, or null if it is not one. Only what every screen relies on
 * is checked (who they are, their place and role, and their batch); the rest is the database's own row and is passed on.
 */
export function readProfile(value: unknown): Profile | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const sound =
    isText(row.id) &&
    isText(row.username) &&
    isText(row.school_number) &&
    typeof row.passout_year === "number" &&
    STATUSES.includes(row.status) &&
    (profileRoles as readonly unknown[]).includes(row.role);
  return sound ? (row as unknown as Profile) : null;
}

// A count the database sent, as a whole number of notices; anything else is no notices, never a guess.
const noticeCount = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0);

/**
 * The member's profile, the vouching flag and the unread count, in one call that runs as the member (so the row rules
 * decide, and a notice from someone they blocked is not counted). If the call fails the answer is the same as when the
 * profile read failed before: no profile, no notices, vouching on. Null when the database says that the member is signed out.
 */
export async function fetchViewerContext(client: Pick<CoreClient, "rpc">, kinds: readonly string[]): Promise<ViewerContext | null> {
  try {
    const { data, error } = await client.rpc("viewer_context", { p_kinds: [...kinds] });
    if (saysSessionEnded(error)) return null;
    const row = error || !Array.isArray(data) ? undefined : data[0];
    if (!row) return failed;
    return { profile: readProfile(row.profile), vouchingEnabled: readVouchingEnabled(row.vouching), unread: noticeCount(row.unread) };
  } catch {
    return failed;
  }
}
