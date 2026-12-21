import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { afterDeleting, callers, makeRole, openDeletionWorld, people, previewSql, type Preview } from "./account-deletion-fixture";
import { refusal, runAs, type Caller } from "./public-counts-fixture";

// Phase 14: only Supabase's sign-in service deletes an account (Phase 15's server asks it to, for the signed-in member
// only). Nothing a visitor, a member, an admin or the server's key can run deletes anyone, and the confirm screen's
// preview tells the signed-in member about their own account and nobody else's.
let db: PGlite;

beforeAll(async () => {
  db = await openDeletionWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

const everyCaller = [...(Object.keys(callers) as Caller[]), "server"] as const;
const zeros: Preview = { photographs: 0, likes: 0, links: 0, last_admin: false };

describe("the deletion preview", () => {
  it("counts the signed-in member's own photographs (not removed ones), likes given and live share links", async () => {
    const expected: Record<Exclude<Caller, "visitor">, Preview> = {
      newcomer: zeros,
      pending: zeros,
      member: { photographs: 3, likes: 1, links: 2, last_admin: false },
      uploader: { photographs: 3, likes: 1, links: 2, last_admin: false },
      admin: { photographs: 1, likes: 0, links: 0, last_admin: true },
      formerCaptain: zeros,
    };
    for (const [as, preview] of Object.entries(expected)) {
      expect({ as, rows: await runAs<Preview>(db, as as Caller, previewSql) }).toEqual({ as, rows: [preview] });
    }
  });

  it("says the admin is not the last one once another admin exists", async () => {
    const rows = await runAs<Preview>(db, "admin", previewSql, makeRole(people.mira, "admin"));
    expect(rows[0]?.last_admin).toBe(false);
  });

  it("names as many photographs as deleting the account removes from the member's own view", async () => {
    for (const [as, who] of [["uploader", people.ravi], ["member", people.mira]] as const) {
      const [preview] = await runAs<Preview>(db, as, previewSql);
      const shown = `select count(*)::int as n from public.photos where deleted_at is null`;
      const [{ n: beforeCount }] = (await db.query<{ n: number }>(shown)).rows as [{ n: number }];
      const { seen } = await afterDeleting(db, who, async () => (await db.query<{ n: number }>(shown)).rows[0]?.n);
      expect({ as, went: beforeCount - Number(seen) }).toEqual({ as, went: preview?.photographs });
    }
  });

  it("is refused to a visitor and to the server's key, and takes no argument to ask about someone else", async () => {
    expect(await refusal(db, "visitor", previewSql)).toBe("42501");
    expect(await refusal(db, "server", previewSql)).toBe("42501");
    expect(await refusal(db, "admin", `select * from public.account_deletion_preview('${people.ravi}')`)).toBe("42883");
  });
});

// Runs one statement as a caller, then (as the owner, in the same rolled-back transaction) reads what is left of Mira.
async function miraAfter(as: (typeof everyCaller)[number], sql: string) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [as === "server" || as === "visitor" ? "" : callers[as]]);
    await db.exec(`set local role ${as === "server" ? "service_role" : as === "visitor" ? "anon" : "authenticated"}`);
    await db.exec("savepoint attempt");
    await db.query(sql).catch(() => db.exec("rollback to savepoint attempt"));
    await db.exec("reset role");
    const left = await db.query<{ n: number }>(
      `select (select count(*) from auth.users where id = $1) + (select count(*) from public.profiles where id = $1)
              + (select count(*) from public.photos where uploader_id = $1) as n`,
      [people.mira],
    );
    return Number(left.rows[0]?.n);
  } finally {
    await db.exec("rollback");
  }
}

describe("nobody can delete another member", () => {
  const attempts = [
    `delete from auth.users where id = '${people.mira}'`,
    `delete from public.profiles where id = '${people.mira}'`,
    `delete from public.photos where uploader_id = '${people.mira}'`,
    `select public.other_admin('${people.mira}')`,
  ];

  it("not a visitor, not any kind of member, not an admin, not the server's key", async () => {
    const [{ n: whole }] = (
      await db.query<{ n: number }>(
        `select (select count(*) from auth.users where id = $1) + (select count(*) from public.profiles where id = $1)
                + (select count(*) from public.photos where uploader_id = $1) as n`,
        [people.mira],
      )
    ).rows as [{ n: number }];
    for (const as of everyCaller.filter((caller) => caller !== "member")) {
      for (const sql of attempts) expect({ as, sql, left: await miraAfter(as, sql) }).toEqual({ as, sql, left: Number(whole) });
    }
  });

  it("the account guard and its helper may be called by nobody", async () => {
    const { rows } = await db.query<{ fn: string; anyone: boolean }>(
      `select p.proname as fn, has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
                or has_function_privilege('service_role', p.oid, 'execute') as anyone
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('guard_account_deletion', 'other_admin')
       order by 1`,
    );
    expect(rows).toEqual([
      { fn: "guard_account_deletion", anyone: false },
      { fn: "other_admin", anyone: false },
    ]);
  });
});
