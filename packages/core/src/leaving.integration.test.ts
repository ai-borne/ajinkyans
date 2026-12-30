import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB_ERROR_CODES, LEAVING_MINUTES, RECORD_LOOKUP_MAX, UPLOAD_HOUR_LIMIT } from "./constants";
import { leaving, openLeavingWorld, startLeavingSql, withoutRecordSql } from "./leaving-fixture";
import { actAs, callers, codeOf, keyNo, photoNo, story, uploadSql, type Caller } from "./posts-fixture";
import { asServer } from "./remove-tags-fixture";
import { tableRightsSql } from "./table-rights";
import { claimSql, counted, refusalAfter as refusal } from "./upload-claims-fixture";

let db: PGlite;
beforeAll(async () => {
  db = await openLeavingWorld("migrated");
  await db.exec(leaving.up);
}, 180_000);
afterAll(() => db?.close());

const KEY = `'${keyNo(70)}'`;
const PHOTO = photoNo(70);
const direct = (as: Caller, id = PHOTO) => uploadSql(id, callers[as], null);
const claimed = (as: Caller, id = PHOTO) => direct(as, id).replace("gen_random_uuid()", KEY);
const NEEDS_CHECK = DB_ERROR_CODES.uploadCheck;
const LEAVING = DB_ERROR_CODES.leaving;
/** Every try of the last day that counts against a member. */
const tries = async (as: Caller) => (await db.query<{ n: number }>("select coalesce(sum(times), 0)::int as n from public.upload_claims where member_id = $1", [callers[as]])).rows[0]!.n;

describe("a photograph that is about to be stored", () => {
  it("counts each time, also under a key that was sent before", async () => {
    await story(db, async () => {
      await db.exec(counted("member", UPLOAD_HOUR_LIMIT - 3, 30));
      for (let sent = 0; sent < 3; sent += 1) await actAs(db, "member", claimSql(KEY));
      expect(await tries("member")).toBe(UPLOAD_HOUR_LIMIT);
      expect(await codeOf(actAs(db, "member", claimSql(KEY)))).toBe(NEEDS_CHECK);
    });
  });

  it("counts under the key of a photograph that has been removed", async () => {
    await story(db, async () => {
      await actAs(db, "member", claimSql(KEY));
      await actAs(db, "member", claimed("member"));
      await db.exec(`update public.photos set deleted_at = now(), deleted_by = '${callers.member}' where id = '${PHOTO}'`);
      await actAs(db, "member", claimSql(KEY));
      expect(await tries("member")).toBe(2);
    });
  });

  it("is not counted a second time when it is saved, so the last one allowed can be", async () => {
    await story(db, async () => {
      await db.exec(counted("member", UPLOAD_HOUR_LIMIT - 1, 30));
      await actAs(db, "member", claimSql(KEY));
      await actAs(db, "member", claimed("member"));
      expect(await tries("member")).toBe(UPLOAD_HOUR_LIMIT);
    });
  });

  it("is counted when it is sent straight to the database, and refused at the limit", async () => {
    expect(await refusal(db, "member", direct("member"), counted("member", UPLOAD_HOUR_LIMIT, 30))).toBe(NEEDS_CHECK);
    await story(db, async () => {
      await actAs(db, "member", direct("member"));
      expect(await tries("member")).toBe(1);
    });
  });
});

describe("a member whose account is being deleted", () => {
  const begun = `insert into public.leaving_members (member_id) values ('${callers.member}');`;
  const minutesAgo = (minutes: number) => `insert into public.leaving_members (member_id, since) values ('${callers.member}', now() - interval '${minutes} minutes');`;

  it("adds no photograph any more, through the app or straight to the database, one claimed before included", async () => {
    expect(await refusal(db, "member", claimSql(), begun)).toBe(LEAVING);
    expect(await refusal(db, "member", direct("member"), begun)).toBe(LEAVING);
    await story(db, async () => {
      await actAs(db, "member", claimSql(KEY));
      await actAs(db, "member", startLeavingSql);
      expect(await codeOf(actAs(db, "member", claimed("member")))).toBe(LEAVING);
    });
  });

  it("is the only one who is held back", async () => {
    expect(await refusal(db, "uploader", claimSql(), begun)).toBe("ran");
  });

  it("may add again when the deletion was left unfinished", async () => {
    expect(await refusal(db, "member", claimSql(), minutesAgo(LEAVING_MINUTES - 1))).toBe(LEAVING);
    expect(await refusal(db, "member", claimSql(), minutesAgo(LEAVING_MINUTES + 1))).toBe("ran");
    expect(leaving.up).toContain(`interval '${LEAVING_MINUTES} minutes'`);
  });

  it("is held back anew by each further round", async () => {
    await story(db, async () => {
      await db.exec(minutesAgo(LEAVING_MINUTES + 1));
      await actAs(db, "member", startLeavingSql);
      expect(await codeOf(actAs(db, "member", claimSql()))).toBe(LEAVING);
    });
  });

  it("waits for a photograph that is being saved at that moment: both take the member's one lock", async () => {
    const lockTakenBy = async (sql: string) => {
      let locks: unknown[] = [];
      await story(db, async () => {
        await actAs(db, "member", sql);
        locks = (await db.query("select classid, objid from pg_locks where locktype = 'advisory' and granted")).rows;
      });
      return locks;
    };
    const leavingLock = await lockTakenBy(startLeavingSql);
    expect(leavingLock).toHaveLength(1);
    // Saving a photograph takes the lock of the burst as well.
    for (const sql of [claimSql(), direct("member")]) expect(await lockTakenBy(sql)).toEqual(expect.arrayContaining(leavingLock));
  });

  it("says so for themselves alone, and nobody else can say it or read it", async () => {
    await story(db, async () => {
      await actAs(db, "member", startLeavingSql);
      expect((await db.query("select member_id from public.leaving_members")).rows).toEqual([{ member_id: callers.member }]);
    });
    for (const as of ["visitor", "server"] as const) expect(await refusal(db, as, startLeavingSql)).toBe("42501");
    expect((await db.query<{ rights: string }>(tableRightsSql("public.leaving_members"))).rows[0]!.rights).toBe(" | ");
    for (const as of ["visitor", "member", "admin", "server"] as const) {
      for (const sql of ["select * from public.leaving_members", "delete from public.leaving_members"]) expect(await refusal(db, as, sql)).toBe("42501");
    }
  });
});

describe("which photographs have no record", () => {
  const REMOVED = photoNo(71);
  const STRAY = photoNo(99);

  it("names those alone: never one that is shown, held or removed", async () => {
    await story(db, async () => {
      await db.exec(`${direct("member")}; ${direct("uploader", REMOVED)}; update public.photos set deleted_at = now(), deleted_by = '${callers.uploader}' where id = '${REMOVED}'`);
      expect(await asServer(db, withoutRecordSql([PHOTO, STRAY, REMOVED, STRAY]))).toEqual([{ id: STRAY }]);
      expect(await asServer(db, withoutRecordSql([PHOTO, REMOVED]))).toEqual([]);
    });
  });

  it("are asked for a limited number at a time", async () => {
    const many = (count: number) => `select count(*)::int as n from public.photos_without_record((select array_agg(gen_random_uuid()) from generate_series(1, ${count})))`;
    expect(await asServer(db, many(RECORD_LOOKUP_MAX))).toEqual([{ n: RECORD_LOOKUP_MAX }]);
    expect(await refusal(db, "server", many(RECORD_LOOKUP_MAX + 1))).toBe("22023");
  });

  it("is told to the server alone", async () => {
    for (const as of ["visitor", "member", "admin"] as const) expect(await refusal(db, as, withoutRecordSql([STRAY]))).toBe("42501");
  });
});
