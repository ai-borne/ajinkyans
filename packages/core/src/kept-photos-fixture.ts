import type { PGlite } from "@electric-sql/pglite";
import { readSupabase } from "./definer-chain-fixture";
import { openLeavingWorld } from "./leaving-fixture";
import { callers, type Caller } from "./posts-fixture";

// What a device may still keep, and a sign-out that is finished later. The world is the database with every migration before this one.
export const KEPT = "20270108120000_kept_photos_and_sign_outs";
export const kept = {
  up: readSupabase(`migrations/${KEPT}.sql`),
  down: readSupabase(`rollbacks/${KEPT}.down.sql`),
  pre: readSupabase(`checks/${KEPT}.pre.sql`),
  post: readSupabase(`checks/${KEPT}.post.sql`),
};

export async function openKeptWorld(step: "before" | "migrated"): Promise<PGlite> {
  const db = await openLeavingWorld("closed");
  if (step === "migrated") await db.exec(kept.up);
  return db;
}

/** The address the Data API answers at, which the count of pages goes by. */
export const at = (path: string) => `select set_config('request.path', '${path}', true);`;
export const QUESTION = at("/rpc/photos_not_shown");
export const notShownSql = (ids: readonly string[]) => `select id from public.photos_not_shown(array[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]) order by id`;

export const sessionNo = (n: number) => `00000000-0000-4000-8000-0000000021e${n}`;
/** One sign-in of a member's, `began` so many minutes ago, with what renews it. */
export const signedIn = (n: number, as: Exclude<Caller, "visitor">, began: number) =>
  `insert into auth.sessions (id, user_id, created_at) values ('${sessionNo(n)}', '${callers[as]}', now() - interval '${began} minutes');
   insert into auth.refresh_tokens (session_id) values ('${sessionNo(n)}'), ('${sessionNo(n)}');`;
/** Ends a member's sign-ins from before the sign-out, for a pass of sign-in `n` that was given and used so many minutes ago. */
export const endSql = (as: Exclude<Caller, "visitor">, n: number, { given, left }: { given: number; left: number }) =>
  `select public.end_sign_ins('${callers[as]}', '${sessionNo(n)}', now() - interval '${given} minutes', now() - interval '${left} minutes') as done`;
