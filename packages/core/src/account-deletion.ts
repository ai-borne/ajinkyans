import { DB_ERROR_CODES } from "./constants";
import type { CoreClient } from "./queries";

// What the "Delete my account" sheet (Phase 15) tells the signed-in member before they confirm, read from
// account_deletion_preview() (Phase 14). The function takes nothing, so it can only ever describe the caller's own account.
export type DeletionPreview = {
  readonly photographs: number;
  readonly likes: number;
  readonly links: number;
  readonly lastAdmin: boolean;
};

const FIELDS = ["last_admin", "likes", "links", "photographs"] as const;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** The database's answer as a DeletionPreview, or null for anything but exactly one row of exactly the four fields. */
export function parseDeletionPreview(data: unknown): DeletionPreview | null {
  if (!Array.isArray(data) || data.length !== 1) return null;
  const [row] = data as unknown[];
  if (typeof row !== "object" || row === null || Array.isArray(row)) return null;
  const keys = Object.keys(row).sort();
  if (keys.length !== FIELDS.length || FIELDS.some((field, index) => keys[index] !== field)) return null;
  const { photographs, likes, links, last_admin: lastAdmin } = row as Record<(typeof FIELDS)[number], unknown>;
  if (!isCount(photographs) || !isCount(likes) || !isCount(links) || typeof lastAdmin !== "boolean") return null;
  return Object.freeze({ photographs, likes, links, lastAdmin });
}

type PreviewClient = Pick<CoreClient, "rpc">;

/** Asks account_deletion_preview(), which takes nothing, and parses the answer. Null on any error. */
export async function fetchDeletionPreview(client: PreviewClient): Promise<DeletionPreview | null> {
  try {
    const { data, error } = await client.rpc("account_deletion_preview");
    return error ? null : parseDeletionPreview(data);
  } catch {
    return null;
  }
}

/** True when the database refused to delete an account because it belongs to the last admin. */
export const isLastAdminRefusal = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === DB_ERROR_CODES.lastAdmin;
