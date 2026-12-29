import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, callers, codeOf, runAs, story, type Caller } from "./posts-fixture";
import {
  addTags, asServer, at, confirming, noTags, NUMBERS, numbersOn, openTagWorld, people, PHOTO, OTHER_PHOTO, remove, rowsOf, tagNo, tagNoticesFor, tagSql,
} from "./remove-tags-fixture";

// A member who took themselves off a photograph stays off it, and what a tag set going goes with the tag: its notice, and an email that
// has not left. Row 97: no tag email to a member who is not confirmed.
let db: PGlite;
beforeAll(async () => {
  db = await openTagWorld({ migrated: true });
}, 180_000);
afterAll(() => db?.close());

const TAG = tagNo(1);
const byRavi = noTags + tagSql(TAG, NUMBERS.mira, people.ravi);
const notes = () => rowsOf(db, "select * from public.tags_taken_off");
const everyone: [Caller, string][] = [["uploader", people.ravi], ["admin", people.admin], ["formerCaptain", callers.formerCaptain]];

describe("a tag taken off by the member it names", () => {
  it("cannot be put back by anybody else, admins included, and the other numbers sent with it are saved", async () => {
    await story(db, async () => {
      await db.exec(byRavi);
      expect(await remove(db, "member", TAG)).toBe(TAG);
      for (const [n, [as, by]] of everyone.entries()) expect(await addTags(db, as, by, [`${800 + n}`, NUMBERS.mira, `${900 + n}`])).toEqual([`${800 + n}`, `${900 + n}`]);
      expect(await numbersOn(db)).not.toContain(NUMBERS.mira);
      // The upload's way of saving, and the server's own.
      await actAs(db, "uploader", `insert into public.photo_tags (photo_id, school_number, created_by) values ('${PHOTO}', '${NUMBERS.mira}', '${people.ravi}')`);
      await db.exec(tagSql(tagNo(7), NUMBERS.mira, null));
      expect(await numbersOn(db)).not.toContain(NUMBERS.mira);
      expect(await tagNoticesFor(db, people.mira)).toEqual([]);
    });
  });

  it("cannot be put back by claiming to be that member", async () => {
    await story(db, async () => {
      await db.exec(byRavi);
      await remove(db, "member", TAG);
      expect(await codeOf(addTags(db, "uploader", people.mira, [NUMBERS.mira]))).toBe("42501");
    });
  });

  it("can be put back by that member, who is then tagged like anybody: removed by another, it can be added again", async () => {
    await story(db, async () => {
      await db.exec(byRavi);
      await remove(db, "member", TAG);
      expect(await addTags(db, "member", people.mira, [NUMBERS.mira])).toEqual([NUMBERS.mira]);
      expect(await notes()).toEqual([]);
      const [again] = await rowsOf(db, `select id from public.photo_tags where school_number = '${NUMBERS.mira}'`);
      await remove(db, "uploader", String(again!.id));
      expect(await addTags(db, "uploader", people.ravi, [NUMBERS.mira])).toEqual([NUMBERS.mira]);
    });
  });

  it("stays off that photograph only", async () => {
    await story(db, async () => {
      await db.exec(byRavi);
      await remove(db, "member", TAG);
      expect(await addTags(db, "uploader", people.ravi, [NUMBERS.mira], OTHER_PHOTO)).toEqual([NUMBERS.mira]);
    });
  });

  it.each([["the tagger and poster", "uploader"], ["an admin", "admin"]] as [string, Caller][])("is not what happened when %s removed it: it can be added again", async (_who, as) => {
    await story(db, async () => {
      await db.exec(byRavi);
      await remove(db, as, TAG);
      expect(await notes()).toEqual([]);
      expect(await addTags(db, "formerCaptain", callers.formerCaptain, [NUMBERS.mira])).toEqual([NUMBERS.mira]);
    });
  });

  it("is kept as two ids, which nobody can read, add or delete through the API", async () => {
    await story(db, async () => {
      await db.exec(byRavi);
      await remove(db, "member", TAG);
      expect(await notes()).toEqual([{ photo_id: PHOTO, member_id: people.mira }]);
    });
    for (const as of ["visitor", "member", "uploader", "admin", "server"] as const) {
      for (const table of ["tags_taken_off", "tag_pace"]) {
        for (const sql of [`select * from public.${table}`, `delete from public.${table}`, `insert into public.${table} (member_id) values ('${people.mira}')`]) expect(await codeOf(runAs(db, as, sql))).toBe("42501");
      }
    }
  });

  it("goes with the photograph", async () => {
    await story(db, async () => {
      await db.exec(byRavi);
      await remove(db, "member", TAG);
      await db.exec(`delete from public.photos where id = '${PHOTO}'`);
      expect(await notes()).toEqual([]);
    });
  });
});

describe("the notice and the email", () => {
  const candidates = async (tagger: string) =>
    (await asServer<{ school_number: string }>(db, "select school_number from public.tag_email_candidates($1, $2)", [PHOTO, tagger])).map((row) => row.school_number);
  const sentToday = async (tagger: string) => (await asServer<{ n: number }>(db, "select public.tag_emails_sent_today($1) as n", [tagger]))[0]!.n;
  const status = (to: string) => `update public.notifications set email_status = '${to}' where kind = 'photo_tag';`;

  it("go with the tag, whoever removed it, and nobody is told", async () => {
    for (const as of ["member", "uploader", "admin"] as Caller[]) {
      await story(db, async () => {
        await db.exec(byRavi + tagSql(tagNo(2), NUMBERS.mira, people.ravi, OTHER_PHOTO));
        expect(await tagNoticesFor(db, people.mira)).toHaveLength(2);
        expect(await candidates(people.ravi)).toEqual([NUMBERS.mira]);
        await remove(db, as, TAG);
        // The notice of the other photograph stays, and there is no new one for anybody.
        expect(await rowsOf(db, "select user_id, photo_id from public.notifications")).toEqual([{ user_id: people.mira, photo_id: OTHER_PHOTO }]);
        expect(await candidates(people.ravi)).toEqual([]);
      });
    }
  });

  it("a like of the same photograph keeps its notice", async () => {
    await story(db, async () => {
      await db.exec(byRavi + `insert into public.notifications (user_id, kind, photo_id, actor_id) values ('${people.ravi}', 'photo_like', '${PHOTO}', '${people.mira}');`);
      await remove(db, "member", TAG);
      expect(await rowsOf(db, "select kind from public.notifications")).toEqual([{ kind: "photo_like" }]);
    });
  });

  it("an email that was sent, or may be on its way, still counts for the tagger's day", async () => {
    for (const [as, counts] of [["sent", 1], ["pending", 1], ["skipped", 0], ["failed", 0]] as const) {
      await story(db, async () => {
        await db.exec(byRavi + status(as));
        await remove(db, "uploader", TAG);
        expect(await sentToday(people.ravi), as).toBe(counts);
        await addTags(db, "uploader", people.ravi, [NUMBERS.mira]);
        await db.exec(status("sent"));
        expect(await sentToday(people.ravi), as).toBe(counts + 1);
      });
    }
  });

  it("yesterday's do not count today", async () => {
    await story(db, async () => {
      await db.exec(byRavi + status("sent") + "update public.notifications set created_at = public.utc_day_start() - interval '1 minute';");
      await remove(db, "uploader", TAG);
      expect(await sentToday(people.ravi)).toBe(0);
      await db.exec(`insert into public.tag_pace (member_id, day, emails) values ('${people.ravi}', public.utc_day_start() - interval '1 day', 9) on conflict (member_id) do update set day = excluded.day, emails = 9;`);
      expect(await sentToday(people.ravi)).toBe(0);
      // The first of today starts the count again.
      await db.exec(tagSql(TAG, NUMBERS.mira, people.ravi) + status("sent"));
      await remove(db, "uploader", TAG);
      expect(await sentToday(people.ravi)).toBe(1);
    });
  });
});

describe("a tag of a member who is not confirmed", () => {
  const theirs = async (on: boolean, then: (number: string) => Promise<void>) =>
    story(db, async () => {
      await db.exec(noTags + confirming(on));
      const number = String((await rowsOf(db, `select school_number from public.profiles where id = '${people.pending}'`))[0]!.school_number);
      await addTags(db, "uploader", people.ravi, [number, NUMBERS.mira]);
      await then(number);
    });
  const picked = async () =>
    (await asServer<{ school_number: string }>(db, "select school_number from public.tag_email_candidates($1, $2) order by 1", [PHOTO, people.ravi])).map((row) => row.school_number);

  it("sends them no email while members are confirmed, and the confirmed member's as before", async () => {
    await theirs(true, async (number) => {
      expect(await tagNoticesFor(db, people.pending)).toEqual([{ photo_id: PHOTO, email_status: "skipped" }]);
      expect(await picked()).toEqual([NUMBERS.mira]);
      expect(number).not.toBe(NUMBERS.mira);
    });
  });

  it("sends none either when confirming is turned on between the tag and the email", async () => {
    await theirs(false, async () => {
      expect(await picked()).toHaveLength(2);
      await db.exec(confirming(true));
      expect(await picked()).toEqual([NUMBERS.mira]);
    });
  });

  it("changes nothing while confirming is off", async () => {
    await theirs(false, async (number) => {
      expect(await tagNoticesFor(db, people.pending)).toEqual([{ photo_id: PHOTO, email_status: "pending" }]);
      expect(await picked()).toEqual([number, NUMBERS.mira].sort());
    });
  });

  it("shows no name in the bell until they are confirmed", async () => {
    for (const [on, name] of [[true, null], [false, "Ravi"]] as const) {
      await theirs(on, async () => {
        await db.exec(at("/rpc/notices_page"));
        const rows = await actAs(db, "pending", "select actor_username from public.notices_page(array['photo_tag', 'photo_like'])");
        expect(rows).toEqual([{ actor_username: name }]);
      });
    }
  });
});
