import type { PGlite } from "@electric-sql/pglite";
import { close, openLimitWorld } from "./daily-limits-fixture";
import { readSupabase } from "./definer-chain-fixture";

// Every try to add a photograph is counted, nothing is added to an account that is being deleted, and the server can ask which
// photographs have no record. The world is the database just before: with the daily limits, and without the step that waits for the app.
export const LEAVING = "20270107120000_uploads_and_leaving";
export const leaving = {
  up: readSupabase(`migrations/${LEAVING}.sql`),
  down: readSupabase(`rollbacks/${LEAVING}.down.sql`),
  pre: readSupabase(`checks/${LEAVING}.pre.sql`),
  post: readSupabase(`checks/${LEAVING}.post.sql`),
};

/** `closed` has every migration there is, in the order they are applied on the live database. */
export async function openLeavingWorld(step: "before" | "migrated" | "closed"): Promise<PGlite> {
  const db = await openLimitWorld("migrated");
  if (step !== "before") await db.exec(leaving.up);
  if (step === "closed") await db.exec(close.up);
  return db;
}

/** What the server asks once a member has begun to delete their account, with that member's own session. */
export const startLeavingSql = "select public.start_leaving()";
export const withoutRecordSql = (ids: readonly string[]) => `select id from public.photos_without_record(array[${ids.map((id) => `'${id}'`).join(",")}]::uuid[])`;
