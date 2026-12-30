import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DAILY_TAG_EMAIL_LIMIT, DAILY_TAG_EMAILS_RECEIVED } from "./constants";
import { choiceOf, claim, claimAll, claimSql, crowdNo, crowdSql, limits, nextDay, numberNo, openLimitWorld, people, tagged } from "./daily-limits-fixture";
import { actAs, burst, codeOf, refusal, runAs, story, type Caller } from "./posts-fixture";
import { asServer, confirming, noTags, NUMBERS, PHOTO, remove, rowsOf, tagNoticesFor } from "./remove-tags-fixture";

// The database alone decides which tag emails go. It takes them and counts them in one step, so whatever is sent has been counted, and
// what cannot be counted is not sent. Both are asked of the database as the live app will find it, with the old way there and without.
let db: PGlite;
beforeAll(async () => {
  db = await openLimitWorld("closed");
}, 180_000);
afterAll(async () => {
  await db?.close();
});
const status = (value: string) => `update public.photos set moderation_status = '${value}' where id = '${PHOTO}';`;
const statuses = () => rowsOf(db, "select email_status, count(*)::int as n from public.notifications where kind = 'photo_tag' group by 1 order by 1");
const numbers = (from: number, count: number) => Array.from({ length: count }, (_, n) => numberNo(from + n));

describe("a tag email", () => {
  it("goes once to the member tagged, with who tagged them, and is counted for both", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira]));
      expect(await claim(db)).toEqual([{ notification_id: expect.any(String), to_email: "mira@example.test", tagger_name: "Ravi" }]);
      expect(await rowsOf(db, "select member_id, what, used from public.daily_counts order by what")).toEqual([
        { member_id: people.mira, what: "tag_email_received", used: 1 },
        { member_id: people.ravi, what: "tag_email_sent", used: 1 },
      ]);
    });
  });

  it("is one, however many equal requests ask for it", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira]));
      expect(await claimAll(db, [PHOTO, PHOTO, PHOTO, PHOTO, PHOTO])).toHaveLength(1);
      expect(await rowsOf(db, "select max(used) as most from public.daily_counts")).toEqual([{ most: 1 }]);
    });
  });

  it("names each tagger by themselves when two have tagged the same photograph", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira]) + tagged(people.mira, [NUMBERS.lata]));
      const names = (await claim(db)).map(({ to_email, tagger_name }) => `${tagger_name} to ${to_email}`);
      expect(names.sort()).toEqual(["Mira to lata@example.test", "Ravi to mira@example.test"]);
    });
  });

  it("goes to nobody who has blocked the tagger since, and to nobody who waits to be confirmed", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira, "5004"]) + `insert into public.member_blocks (blocker_id, blocked_id) values ('${people.mira}', '${people.ravi}');`);
      expect(await claim(db)).toEqual([]);
    });
    await story(db, async () => {
      await db.exec(confirming(false) + noTags + tagged(people.ravi, ["5004"]));
      expect(await claim(db)).toHaveLength(1);
    });
  });
});

describe("the limit for the one who tags", () => {
  it("holds over six posts, and the bell still has every tag", async () => {
    await story(db, async () => {
      const posts = [...burst, ...(await rowsOf(db, `select id from public.photos where uploader_id = '${people.mira}' and moderation_status = 'clear' and deleted_at is null limit 1`)).map(({ id }) => String(id))];
      expect(posts).toHaveLength(6);
      await db.exec(noTags + crowdSql(60) + posts.map((photo, n) => tagged(people.ravi, numbers(1 + n * 10, 10), photo)).join("\n"));
      const sent = await claimAll(db, posts);
      expect(sent).toHaveLength(DAILY_TAG_EMAIL_LIMIT);
      expect(await statuses()).toEqual([{ email_status: "sent", n: DAILY_TAG_EMAIL_LIMIT }, { email_status: "skipped", n: 60 - DAILY_TAG_EMAIL_LIMIT }]);
      // Left out for good: nothing is saved up for the next day.
      await db.exec(nextDay);
      expect(await claimAll(db, posts)).toEqual([]);
    });
  });

  it("counts the day an email goes, not the day of the tag", async () => {
    await story(db, async () => {
      await db.exec(noTags + crowdSql(50) + tagged(people.ravi, numbers(1, 20), burst[0]!) + tagged(people.ravi, numbers(21, 20), burst[1]!));
      await db.exec("update public.notifications set created_at = now() - interval '1 day' where kind = 'photo_tag'");
      expect(await claimAll(db, burst)).toHaveLength(DAILY_TAG_EMAIL_LIMIT);
      await db.exec(tagged(people.ravi, numbers(41, 1), burst[2]!));
      expect(await claimAll(db, burst)).toEqual([]);
      await db.exec(nextDay + tagged(people.ravi, numbers(42, 1), burst[3]!));
      expect(await claimAll(db, burst)).toHaveLength(1);
    });
  });

  it("does not come back when a tag is taken off again", async () => {
    await story(db, async () => {
      await db.exec(noTags + crowdSql(21) + tagged(people.ravi, numbers(1, 20)));
      expect(await claim(db)).toHaveLength(DAILY_TAG_EMAIL_LIMIT);
      for (const { id } of await rowsOf(db, "select id from public.photo_tags")) await remove(db, "uploader", String(id));
      await db.exec(tagged(people.ravi, numbers(21, 1)));
      expect(await claim(db)).toEqual([]);
    });
  });
});

describe("the limit for the one who is tagged", () => {
  it("holds for everybody's emails together, and the bell still has every tag", async () => {
    await story(db, async () => {
      await db.exec(noTags + crowdSql(8) + `insert into public.photos (id, uploader_id, display_key, master_key, batch_year, moderation_status)
        select i, '${people.ravi}', 'photos/' || i || '/display.webp', 'photos/' || i || '/master.jpg', 1998, 'clear' from (select ('00000000-0000-4000-8000-0000000021' || lpad(n::text, 2, '0'))::uuid as i from generate_series(1, 8) n) made;`);
      const photos = Array.from({ length: 8 }, (_, n) => `00000000-0000-4000-8000-0000000021${String(n + 1).padStart(2, "0")}`);
      await db.exec(photos.map((photo, n) => tagged(crowdNo(n + 1), [NUMBERS.mira], photo)).join("\n"));
      expect(await claimAll(db, photos)).toHaveLength(DAILY_TAG_EMAILS_RECEIVED);
      expect(await tagNoticesFor(db, people.mira)).toHaveLength(8);
      // Those who were left out have not used up their own.
      expect(await rowsOf(db, "select count(*)::int as n from public.daily_counts where what = 'tag_email_sent'")).toEqual([{ n: DAILY_TAG_EMAILS_RECEIVED }]);
    });
  });
});

describe("a photograph that is not to be seen", () => {
  it.each(["pending", "quarantined"])("sends nothing while it is %s, and sends once it has been let through", async (held) => {
    await story(db, async () => {
      await db.exec(noTags + status(held) + tagged(people.ravi, [NUMBERS.mira]));
      expect(await claim(db)).toEqual([]);
      expect(await rowsOf(db, "select * from public.daily_counts")).toEqual([]);
      await db.exec(status("clear"));
      expect(await claim(db)).toHaveLength(1);
    });
  });

  it("sends nothing once it is removed", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira]) + `update public.photos set deleted_at = now(), deleted_by = '${people.ravi}' where id = '${PHOTO}';`);
      expect(await claim(db)).toEqual([]);
    });
  });
});

describe("the member's own choice", () => {
  const mine = `select * from public.my_notification_choices()`;
  const choose = (on: boolean) => `select public.choose_notifications(${on})`;

  it("is on until they say otherwise, and stops the emails at once, never the bell", async () => {
    await story(db, async () => {
      await db.exec(noTags);
      expect(await actAs(db, "member", mine)).toEqual([{ tag_email: true }]);
      await db.exec(tagged(people.ravi, [NUMBERS.mira]));
      await actAs(db, "member", choose(false));
      expect(await actAs(db, "member", mine)).toEqual([{ tag_email: false }]);
      expect(await claim(db)).toEqual([]);
      const bell = await actAs(db, "member", `select set_config('request.path', '/rpc/notices_page', true)`).then(() => actAs(db, "member", `select kind from public.notices_page(array['photo_tag'])`));
      expect(bell).toEqual([{ kind: "photo_tag" }]);
      // Switched on again, it is for the tags that come after.
      await actAs(db, "member", choose(true));
      expect(await claim(db)).toEqual([]);
      await db.exec(tagged(people.ravi, [NUMBERS.mira], burst[1]!));
      expect(await claim(db, burst[1]!)).toHaveLength(1);
    });
  });

  it("is theirs alone: nobody chooses for or reads of another", async () => {
    await story(db, async () => {
      await actAs(db, "member", choose(false));
      for (const as of ["uploader", "admin"] as const) expect(await actAs(db, as, mine)).toEqual([{ tag_email: true }]);
      await actAs(db, "uploader", choose(true));
      expect(await rowsOf(db, `select tag_email from public.notification_choices where member_id = '${people.mira}'`)).toEqual([{ tag_email: false }]);
    });
    for (const as of ["visitor", "newcomer", "member", "admin", "server"] as (Caller | "server")[]) {
      expect(await refusal(db, as, "select * from public.notification_choices")).toBe("42501");
      expect(await refusal(db, as, choiceOf(people.mira, false))).toBe("42501");
    }
    for (const as of ["visitor", "server"] as const) for (const sql of [mine, choose(false)]) expect(await refusal(db, as, sql)).toBe("42501");
    expect(await refusal(db, "newcomer", choose(false))).toBe("23503");
    expect(await refusal(db, "member", "select public.choose_notifications(null)")).toBe("23502");
  });
});

describe("what goes wrong", () => {
  it("sends nothing when the count cannot be read or written, and leaves the tag waiting", async () => {
    for (const broken of ["alter table public.daily_counts rename to elsewhere", "alter table public.daily_counts add constraint full_up check (used < 0) not valid", "alter table public.notification_choices rename to elsewhere"]) {
      await story(db, async () => {
        await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira]) + broken);
        await db.exec("savepoint asked");
        expect(await codeOf(claim(db)), broken).not.toBe("ran");
        await db.exec("rollback to savepoint asked");
        expect(await statuses()).toEqual([{ email_status: "pending", n: 1 }]);
      });
    }
  });

  it("notes the ones the email service would not take, which stay counted and are not sent again", async () => {
    await story(db, async () => {
      await db.exec(noTags + tagged(people.ravi, [NUMBERS.mira, NUMBERS.lata]));
      const sent = await claim(db);
      await asServer(db, "select public.tag_emails_failed($1::uuid[])", [[sent[0]!.notification_id]]);
      expect(await statuses()).toEqual([{ email_status: "failed", n: 1 }, { email_status: "sent", n: 1 }]);
      expect(await claim(db)).toEqual([]);
      expect(await rowsOf(db, "select used from public.daily_counts where what = 'tag_email_sent'")).toEqual([{ used: 2 }]);
    });
  });
});

describe("who may ask", () => {
  it.each(["visitor", "newcomer", "pending", "member", "uploader", "admin"] as Caller[])("not a %s: only the server's own key picks emails, marks them or reads a count", async (as) => {
    for (const sql of [claimSql(), "select public.tag_emails_failed('{}')", `select public.count_today('${people.mira}', 'vouch')`, `select public.used_today('${people.mira}', 'vouch')`, "select * from public.daily_counts"]) {
      expect(await refusal(db, as, sql), sql).toBe("42501");
    }
  });

  it("the server cannot reach the counts by themselves either", async () => {
    expect(await refusal(db, "server", claimSql())).toBe("ran");
    for (const sql of [`select public.count_today('${people.mira}', 'vouch')`, `select public.used_today('${people.mira}', 'vouch')`, "select * from public.daily_counts", "delete from public.daily_counts"]) {
      expect(await refusal(db, "server", sql), sql).toBe("42501");
    }
  });
});

// One connection cannot race itself. What makes two safe is that each holds the one lock until it is saved, and looks only once it has it.
describe("two requests at once", () => {
  const body = limits.up.slice(limits.up.indexOf("function public.claim_tag_emails("), limits.up.indexOf("revoke all on function public.claim_tag_emails("));

  it("wait for each other, whatever the photograph and whoever tagged: there is one lock, held until it is saved", async () => {
    const locks = () => rowsOf(db, "select objid from pg_locks where locktype = 'advisory' and granted");
    await story(db, async () => {
      expect(await locks()).toHaveLength(0);
      await claim(db);
      await claim(db, burst[1]!);
      expect(await locks()).toHaveLength(1);
    });
    expect(await locks()).toHaveLength(0);
  });

  it("look and count only once they have the lock", () => {
    const lock = body.indexOf("pg_advisory_xact_lock");
    expect(lock).toBeGreaterThan(0);
    for (const step of ["from public.photos", "from public.notifications", "used_today(", "count_today("]) expect(body.indexOf(step), step).toBeGreaterThan(lock);
  });
});

describe("the numbers and the day", () => {
  it("are the app's own", () => {
    expect(limits.up).toContain(`'tag_email_sent') < ${DAILY_TAG_EMAIL_LIMIT}`);
    expect(limits.up).toContain(`'tag_email_received') < ${DAILY_TAG_EMAILS_RECEIVED}`);
  });

  it("start again on the next day, and never because a request that waited still has the day before", async () => {
    const used = async () => (await rowsOf(db, `select public.used_today('${people.mira}', 'vouch') as n`))[0]!.n;
    const count = () => rowsOf(db, `select public.count_today('${people.mira}', 'vouch') as n`);
    await story(db, async () => {
      expect(await used()).toBe(0);
      expect(await count()).toEqual([{ n: 1 }]);
      expect(await count()).toEqual([{ n: 2 }]);
      await db.exec("update public.daily_counts set day = day + 1");
      expect(await count()).toEqual([{ n: 3 }]);
      await db.exec("update public.daily_counts set day = day - 2");
      expect(await used()).toBe(0);
      expect(await count()).toEqual([{ n: 1 }]);
    });
  });

  it("give the member nothing to read but their own bell", async () => {
    expect(await runAs(db, "member", "select has_table_privilege('public.daily_counts', 'select') as may")).toEqual([{ may: false }]);
  });
});
