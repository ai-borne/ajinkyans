import { SHARE_HASH_PATTERN, SHARE_TOKEN_PATTERN, glanceHashesMatch, glanceTokenMatches } from "@ajinkyans/core";
import type { FamilyDb } from "./family-service";
import { readGlanceRow } from "./glance-row";

// The whole-archive family link already sent, read only: it can no longer be made or replaced (Sunil's decision 3 of 20
// December 2026, and the database refuses it too). Each check reads its row afresh, so it stops the moment it ends.

export async function matchingGlanceHash(service: FamilyDb, cookie: string | null): Promise<string | null> {
  if (!cookie || !SHARE_HASH_PATTERN.test(cookie)) return null;
  const row = await readGlanceRow(service, new Date());
  if (!row || !glanceHashesMatch(row.token_hash, cookie)) return null;
  return row.token_hash;
}

export async function presentedGlanceHash(service: FamilyDb, token: string): Promise<string | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const row = await readGlanceRow(service, new Date());
  if (!row || !(await glanceTokenMatches(row.token_hash, token))) return null;
  return row.token_hash;
}
