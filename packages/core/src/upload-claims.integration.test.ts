import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { afterDeleting, catalogue } from "./account-deletion-fixture";
import { DB_ERROR_CODES, MAX_PHOTOS_PER_POST, UPLOAD_BURST_LIMIT, UPLOAD_DAY_LIMIT, UPLOAD_HOUR_LIMIT } from "./constants";
import { actAs, callers, codeOf, keyNo, people, photoNo, story, uploadSql, type Caller } from "./posts-fixture";
import { tableRightsSql } from "./table-rights";
import { claimsDown, claimsOf, claimsUp, claimSql, counted, openClaimsWorld, passedSql, refusalAfter as refusal } from "./upload-claims-fixture";

// A photograph no longer carries a bot check of its own. What holds a stolen session back is this count, so it has to hold for
// every way in: the app, two tabs at once, and a request sent straight to the database. Since 20270107120000_uploads_and_leaving.sql a key
// that is sent again counts again (leaving.integration.test.ts); here the database is as it was before that.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

const uploaders: Caller[] = ["member", "uploader", "admin", "formerCaptain"];
const NEEDS_CHECK = DB_ERROR_CODES.uploadCheck;
const KEY = `'${keyNo(70)}'`;
const PHOTO = photoNo(70);
/** Sent straight to the database, with a key nobody claimed. */
const direct = (as: Caller, id = PHOTO) => uploadSql(id, callers[as], null);
/** What the route saves once its key has been claimed. */
const claimed = (as: Caller, key = KEY, id = PHOTO) => direct(as, id).replace("gen_random_uuid()", key);

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openClaimsWorld({ migrated: false })));
  for (const db of [after, undone]) {
    await db.exec(claimsUp());
    await db.exec(claimsUp());
  }
  await undone.exec(claimsDown());
  await undone.exec(claimsDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the numbers", () => {
  it("never ask a member who posts a reunion album: two full posts in an hour, with room to spare", () => {
    expect(UPLOAD_HOUR_LIMIT).toBeGreaterThanOrEqual(2 * MAX_PHOTOS_PER_POST);
    expect(UPLOAD_HOUR_LIMIT).toBeGreaterThan(UPLOAD_BURST_LIMIT);
    expect(UPLOAD_DAY_LIMIT).toBeGreaterThan(UPLOAD_HOUR_LIMIT);
  });

  it("are the app's own in the migration", () => {
    expect(claimsUp()).toContain(`v_hour >= ${UPLOAD_HOUR_LIMIT} or v_day >= ${UPLOAD_DAY_LIMIT} then`);
    expect(claimsUp()).toContain(`errcode = '${NEEDS_CHECK}'`);
  });
});

describe("asking before a photograph is stored", () => {
  it.each(uploaders)("lets a %s add the hour's last one, and asks for a check at the next", async (as) => {
    expect(await refusal(after, as, claimSql(), counted(as, UPLOAD_HOUR_LIMIT - 1, 30))).toBe("ran");
    expect(await refusal(after, as, claimSql(), counted(as, UPLOAD_HOUR_LIMIT, 30))).toBe(NEEDS_CHECK);
  });

  it("asks for a check at the day's limit too, however slowly they came", async () => {
    expect(await refusal(after, "member", claimSql(), counted("member", UPLOAD_DAY_LIMIT - 1, 120))).toBe("ran");
    expect(await refusal(after, "member", claimSql(), counted("member", UPLOAD_DAY_LIMIT, 120))).toBe(NEEDS_CHECK);
  });

  it("counts one member's photographs only against that member", async () => {
    expect(await refusal(after, "uploader", claimSql(), counted("member", UPLOAD_DAY_LIMIT, 30))).toBe("ran");
  });

  it("counts a photograph once, however often a dropped line sends it again, also at the limit", async () => {
    await story(after, async () => {
      await after.exec(counted("member", UPLOAD_HOUR_LIMIT - 1, 30));
      for (let sent = 0; sent < 3; sent += 1) await actAs(after, "member", claimSql(KEY));
      expect(await claimsOf(after, "member")).toBe(UPLOAD_HOUR_LIMIT);
      expect(await codeOf(actAs(after, "member", claimSql()))).toBe(NEEDS_CHECK);
    });
  });

  it("forgets what is more than a day old, so a member's rows never grow", async () => {
    await story(after, async () => {
      await after.exec(counted("member", UPLOAD_DAY_LIMIT, 24 * 60 + 1));
      await after.exec(counted("uploader", 3, 24 * 60 + 1));
      await actAs(after, "member", claimSql());
      expect(await claimsOf(after, "member")).toBe(1);
      expect(await claimsOf(after, "uploader")).toBe(3);
    });
  });

  it("is refused to a visitor, a pending member and the server, and wants a key", async () => {
    for (const as of ["visitor", "pending", "server"] as const) expect(await refusal(after, as, claimSql())).toBe("42501");
    expect(await refusal(after, "member", claimSql("null"))).toBe("22023");
  });
});

describe("a photograph sent straight to the database", () => {
  it.each(uploaders)("is counted for a %s as well, and refused at the limit", async (as) => {
    expect(await refusal(before, as, direct(as))).toBe("ran");
    expect(await refusal(after, as, direct(as), counted(as, UPLOAD_HOUR_LIMIT, 30))).toBe(NEEDS_CHECK);
    await story(after, async () => {
      await actAs(after, as, direct(as));
      expect(await claimsOf(after, as)).toBe(1);
    });
  });

  it("is not counted again when it was claimed first, so the last one allowed can be saved", async () => {
    await story(after, async () => {
      await after.exec(counted("member", UPLOAD_HOUR_LIMIT - 1, 30));
      await actAs(after, "member", claimSql(KEY));
      await actAs(after, "member", claimed("member"));
      expect(await claimsOf(after, "member")).toBe(UPLOAD_HOUR_LIMIT);
    });
  });

  it("cannot use one claim for two photographs", async () => {
    await story(after, async () => {
      await actAs(after, "member", claimed("member"));
      expect(await codeOf(actAs(after, "member", claimed("member", KEY, photoNo(71))))).toBe(DB_ERROR_CODES.duplicate);
    });
  });

  it("is counted by its own id when it has no key", async () => {
    await story(after, async () => {
      await actAs(after, "member", claimed("member", "null"));
      expect((await after.query(`select upload_key from public.upload_claims where member_id = $1`, [callers.member])).rows).toEqual([{ upload_key: PHOTO }]);
    });
  });

  it("in another member's name is refused as before, and tells nothing of how much that member has added", async () => {
    const asAnother = uploadSql(PHOTO, callers.uploader, null);
    for (const setup of ["", counted("uploader", UPLOAD_DAY_LIMIT, 30)]) expect(await refusal(after, "member", asAnother, setup)).toBe("42501");
  });
});

describe("a check that was passed", () => {
  it("starts that member's count again, and nobody else's", async () => {
    await story(after, async () => {
      await after.exec(counted("member", UPLOAD_DAY_LIMIT, 30) + counted("uploader", UPLOAD_DAY_LIMIT, 30));
      await after.exec("set local role service_role");
      await after.exec(passedSql(callers.member));
      await after.exec("reset role");
      await actAs(after, "member", claimSql());
      expect(await codeOf(actAs(after, "uploader", claimSql()))).toBe(NEEDS_CHECK);
    });
  });

  it("does not lift the burst, which no check does", async () => {
    await story(after, async () => {
      await after.exec(`update public.photos set created_at = now() - interval '1 day' where uploader_id = '${callers.member}'`);
      for (let n = 0; n < UPLOAD_BURST_LIMIT; n += 1) await after.exec(direct("member").replaceAll(PHOTO, crypto.randomUUID()));
      await after.exec(passedSql(callers.member));
      expect(await codeOf(actAs(after, "member", direct("member")))).toBe(DB_ERROR_CODES.tooMany);
    });
  });

  it("can be said by the server alone: no member can lift a limit, their own or another's", async () => {
    for (const as of ["visitor", "pending", "member", "admin"] as const) {
      expect(await refusal(after, as, passedSql(as === "visitor" ? callers.member : callers[as]))).toBe("42501");
    }
  });
});

describe("the count itself", () => {
  it("can be read or changed by nobody through the API", async () => {
    expect((await after.query<{ rights: string }>(tableRightsSql("public.upload_claims"))).rows[0]!.rights).toBe(" | ");
    for (const as of ["visitor", "member", "admin", "server"] as const) {
      for (const sql of [`select * from public.upload_claims`, `delete from public.upload_claims`, `update public.upload_claims set claimed_at = now()`]) {
        expect(await refusal(after, as, sql)).toBe("42501");
      }
    }
  });

  it("goes with the member's account", async () => {
    const left = () => claimsOf(after, "uploader");
    const { outcome, seen } = await afterDeleting(after, people.ravi, left, counted("uploader", 5, 30));
    expect([callers.uploader, outcome, seen]).toEqual([people.ravi, "ran", 0]);
  });
});

// One connection cannot race itself. What makes two safe is that each holds the member's lock until it is saved, and counts only
// once it has it. (A race on a real Postgres is in the pull request.)
describe("two tabs at once", () => {
  const locks = async () => (await after.query(`select objid from pg_locks where locktype = 'advisory' and granted`)).rows.length;

  it("wait for each other: the lock is the member's, and outlasts the request", async () => {
    await story(after, async () => {
      expect(await locks()).toBe(0);
      await actAs(after, "member", claimSql());
      await actAs(after, "member", claimSql());
      expect(await locks()).toBe(1);
      await actAs(after, "uploader", claimSql());
      expect(await locks()).toBe(2);
    });
    expect(await locks()).toBe(0);
  });

  it("count only once they have the lock", () => {
    const body = claimsUp().replace(/--.*$/gm, "");
    expect(body.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(0);
    expect(body.indexOf("count(*)")).toBeGreaterThan(body.indexOf("pg_advisory_xact_lock"));
  });
});

describe("the rollback, even run twice", () => {
  it("puts every function, trigger and right back as it was, and photographs are added as before", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    expect(await refusal(undone, "member", direct("member"))).toBe("ran");
  });
});
