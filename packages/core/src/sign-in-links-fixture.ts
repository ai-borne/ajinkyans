import type { PGlite } from "@electric-sql/pglite";
import { openCleanWorld } from "./clean-text-fixture";
import type { SignInProvider } from "./constants";
import { readSupabase } from "./definer-chain-fixture";
import { callers, type Caller } from "./posts-fixture";

// Phase 18a: a second sign-in joins an account only when its member asked for it. The world is the database as it is live, with a
// Google sign-in for every member, as they have today. `migrated` applies this phase.
export const linksName = "20261228120000_sign_in_links";
export const linksUp = () => readSupabase(`migrations/${linksName}.sql`);
export const linksDown = () => readSupabase(`rollbacks/${linksName}.down.sql`);
export const linksPre = () => readSupabase(`checks/${linksName}.pre.sql`);
export const linksPost = () => readSupabase(`checks/${linksName}.post.sql`);

export async function openSignInLinksWorld(options: { migrated: boolean }) {
  const db = await openCleanWorld({ migrated: true });
  await db.exec(
    `insert into auth.identities (provider_id, user_id, provider) select 'google-' || id, id, 'google' from public.profiles;`,
  );
  if (options.migrated) await db.exec(linksUp());
  return db;
}

export const askSql = (provider: string) => `select public.ask_sign_in_link('${provider}')`;

/** What the sign-in service does, as its own role, when it adds a way to sign in to an account. */
export async function joinSignIn(db: PGlite, userId: string, provider: SignInProvider, subject = `${provider}-new`) {
  await db.exec("set local role supabase_auth_admin");
  await db.query(`insert into auth.identities (provider_id, user_id, provider) values ($1, $2, $3)`, [subject, userId, provider]);
  await db.exec("reset role");
}

export const signInsOf = async (db: PGlite, userId: string) =>
  (await db.query<{ provider: string }>(`select provider from auth.identities where user_id = $1 order by provider`, [userId])).rows.map(
    ({ provider }) => provider,
  );

export const requestsOf = async (db: PGlite, as: Caller) =>
  (await db.query<{ provider: string }>(`select provider from public.sign_in_links where member_id = $1`, [callers[as]])).rows;
