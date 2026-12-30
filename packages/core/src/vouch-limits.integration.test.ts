import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DAILY_VOUCH_LIMIT, VOUCH_WAIT_DAYS } from "./constants";
import { crowdNo, crowdSql, limits, nextDay, openLimitWorld, people } from "./daily-limits-fixture";
import { callers, codeOf, refusal, story, type Caller } from "./posts-fixture";
import { asServer, rowsOf } from "./remove-tags-fixture";

// Who may vouch, and how often: the database holds both, so it is the same for the website, an app and a request of one's own making.
let db: PGlite;
beforeAll(async () => {
  db = await openLimitWorld("migrated");
}, 180_000);
afterAll(async () => {
  await db?.close();
});
const HASH = "b".repeat(64);
const vouchSql = (voucher: string, subject: string) => `select public.vouch_by_server('${voucher}', '${subject}', '${HASH}')`;
const vouch = (voucher: string, subject: string) => asServer(db, vouchSql(voucher, subject));
const waiting = (count: number) =>
  `${crowdSql(count)} select set_config('ajinkyans.privileged', '1', true); update public.profiles set status = 'pending' where username like 'Crowd %';`;
/** How long ago a member was confirmed, as their own vouch says. */
const confirmedAgo = (member: string, ago: string) =>
  `delete from public.vouches where subject_id = '${member}';
   insert into public.vouches (subject_id, vouched_by, school_number, ip_hash, created_at) select id, '${people.admin}', school_number, '${HASH}', now() - interval '${ago}' from public.profiles where id = '${member}';`;
/** Asks, and goes on with the story whatever the answer. */
const answer = async (work: () => Promise<unknown>) => {
  await db.exec("savepoint asked");
  const said = await work().then(() => "ran", (error: Error) => error.message);
  if (said !== "ran") await db.exec("rollback to savepoint asked");
  return said;
};
const LONG = `${VOUCH_WAIT_DAYS} days`;
const FULL = "too many vouches today";
const EARLY = "too soon to vouch";

describe("the vouches of one day", () => {
  it.each([["a member", people.mira], ["an admin", people.admin]])("are at most five for %s; the sixth is refused and opens nothing", async (_, voucher) => {
    await story(db, async () => {
      await db.exec(waiting(7) + confirmedAgo(people.mira, LONG));
      for (let n = 1; n <= DAILY_VOUCH_LIMIT; n += 1) expect(await answer(() => vouch(voucher, crowdNo(n)))).toBe("ran");
      expect(await answer(() => vouch(voucher, crowdNo(6)))).toBe(FULL);
      expect(await rowsOf(db, "select count(*)::int as n from public.profiles where username like 'Crowd %' and status = 'vouched'")).toEqual([{ n: DAILY_VOUCH_LIMIT }]);
      await db.exec(nextDay);
      expect(await answer(() => vouch(voucher, crowdNo(6)))).toBe("ran");
    });
  });

  it("do not come back when a member vouched for deletes their account", async () => {
    await story(db, async () => {
      await db.exec(waiting(6) + confirmedAgo(people.mira, LONG));
      for (let n = 1; n <= DAILY_VOUCH_LIMIT; n += 1) await vouch(people.mira, crowdNo(n));
      await db.exec(`delete from auth.users where id = '${crowdNo(1)}'`);
      expect(await answer(() => vouch(people.mira, crowdNo(6)))).toBe(FULL);
    });
  });

  it("are used up only by a vouch that counts", async () => {
    await story(db, async () => {
      await db.exec(waiting(5) + confirmedAgo(people.mira, LONG));
      for (let n = 0; n < 3; n += 1) expect(await answer(() => vouch(people.mira, people.ravi))).toBe("already vouched");
      for (let n = 1; n <= DAILY_VOUCH_LIMIT; n += 1) expect(await answer(() => vouch(people.mira, crowdNo(n)))).toBe("ran");
    });
  });

  it("are counted before the vouch is written, on a row that is locked until it is saved", () => {
    const body = limits.up.slice(limits.up.indexOf("function public.vouch_by_server("));
    expect(body.indexOf("count_today(p_voucher, 'vouch')")).toBeGreaterThan(0);
    expect(body.indexOf("insert into public.vouches")).toBeGreaterThan(body.indexOf("count_today(p_voucher, 'vouch')"));
  });
});

describe("a new member", () => {
  it("vouches for others only once the days have gone by", async () => {
    await story(db, async () => {
      await db.exec(waiting(2) + confirmedAgo(people.mira, "0 days"));
      expect(await answer(() => vouch(people.mira, crowdNo(1)))).toBe(EARLY);
      await db.exec(confirmedAgo(people.mira, `${LONG} -1 minute`));
      expect(await answer(() => vouch(people.mira, crowdNo(1)))).toBe(EARLY);
      await db.exec(confirmedAgo(people.mira, LONG));
      expect(await answer(() => vouch(people.mira, crowdNo(1)))).toBe("ran");
    });
  });

  it("does not go round it by vouching on: whoever they would confirm has to wait too", async () => {
    await story(db, async () => {
      await db.exec(waiting(2) + confirmedAgo(people.mira, LONG));
      await vouch(people.mira, crowdNo(1));
      expect(await answer(() => vouch(crowdNo(1), crowdNo(2)))).toBe(EARLY);
    });
  });

  it("waits, too, when nothing says since when they are confirmed; an admin never waits", async () => {
    await story(db, async () => {
      await db.exec(waiting(2) + `delete from public.vouches;`);
      expect(await answer(() => vouch(people.mira, crowdNo(1)))).toBe(EARLY);
      expect(await answer(() => vouch(people.admin, crowdNo(1)))).toBe("ran");
    });
  });

  it("is still told first what was wrong before, in the same words", async () => {
    await story(db, async () => {
      expect(await answer(() => vouch(people.mira, people.mira))).toBe("you cannot vouch for yourself");
      expect(await answer(() => vouch(people.pending, people.mira))).toBe("only a vouched alumnus can vouch");
      expect(await answer(() => vouch(people.admin, people.mira))).toBe("already vouched");
      expect(await answer(() => vouch(people.admin, "00000000-0000-4000-8000-00000000dead"))).toBe("profile not found");
    });
  });
});

describe("who may ask, and the numbers", () => {
  it.each(["visitor", "newcomer", "pending", "member", "admin"] as Caller[])("a %s who asks the database directly is refused", async (as) => {
    expect(await refusal(db, as, vouchSql(callers.member, people.pending))).toBe("42501");
  });

  it("are the app's own", async () => {
    expect(limits.up).toContain(`count_today(p_voucher, 'vouch') > ${DAILY_VOUCH_LIMIT}`);
    expect(limits.up).toContain(`interval '${VOUCH_WAIT_DAYS} days'`);
    expect(await codeOf(db.query("select public.count_today($1, 'something else')", [people.mira]))).toBe("23514");
  });
});
