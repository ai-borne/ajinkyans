import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOTICE_KINDS, REPORT_DAILY_LIMIT, REPORT_HOLD_THRESHOLD, REPORT_NOTE_MAX, REPORT_REASONS } from "./constants";
import {
  asMember,
  openReports,
  openReportsWorld,
  people,
  report,
  reportNotices,
  resetReports,
  resolve,
  shots,
  statusOf,
} from "./reports-blocks-fixture";

// Phase 8: filing reports, the daily cap, the auto-hold after three different members, and who may read and resolve.
let db: PGlite;

beforeAll(async () => {
  db = await openReportsWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(() => resetReports(db));

const reporters = [people.one, people.two, people.three] as const;
const readReports = async (who: string) =>
  (await asMember<{ reporter_id: string }>(db, who, `select reporter_id from public.photo_reports`)).rows;

describe("filing a report", () => {
  it("lets a vouched member report a photograph they can read, once; a second open report is refused", async () => {
    await report(db, people.one, shots.clear, REPORT_REASONS[0], "Not from our school");
    await expect(report(db, people.one, shots.clear, REPORT_REASONS[1])).rejects.toThrow(/duplicate key/);
    expect(await openReports(db, shots.clear)).toBe(1);
  });

  it("accepts every reason, and refuses any other", async () => {
    const targets = [shots.clear, shots.second, shots.pestShot, shots.oneShot];
    expect(targets).toHaveLength(REPORT_REASONS.length);
    for (const [index, reason] of REPORT_REASONS.entries()) await report(db, people.two, targets[index] ?? shots.clear, reason);
    await expect(report(db, people.three, shots.clear, "spam")).rejects.toThrow(/invalid input value/);
  });

  it(`keeps the note to ${REPORT_NOTE_MAX} characters`, async () => {
    await report(db, people.one, shots.clear, "other", "x".repeat(REPORT_NOTE_MAX));
    await expect(report(db, people.two, shots.clear, "other", "x".repeat(REPORT_NOTE_MAX + 1))).rejects.toThrow(/check constraint/);
  });

  it("fills in the reporter from the session, and refuses a report in another member's name", async () => {
    await expect(
      asMember(db, people.one, `insert into public.photo_reports (photo_id, reason, reporter_id) values ($1, 'other', $2)`, [
        shots.clear,
        people.two,
      ]),
    ).rejects.toThrow(/permission denied/);
  });

  it("refuses a pending member, a removed or unreadable photograph, and the uploader's own", async () => {
    await expect(report(db, people.pending, shots.clear)).rejects.toThrow(/row-level security/);
    await expect(report(db, people.one, shots.removed)).rejects.toThrow(/row-level security/);
    await expect(report(db, people.one, shots.held)).rejects.toThrow(/row-level security/);
    await expect(report(db, people.uploader, shots.clear)).rejects.toThrow(/row-level security/);
  });

  it(`stops a member after ${REPORT_DAILY_LIMIT} reports in a day`, async () => {
    const extra = Array.from({ length: REPORT_DAILY_LIMIT }, (_, n) => `00000000-0000-4000-8000-0000000009${String(n).padStart(2, "0")}`);
    for (const photo of extra) {
      await db.query(
        `insert into public.photos (id, uploader_id, display_key, master_key, moderation_status)
         values ($1::uuid, $2, 'photos/' || $1::text || '/display.webp', 'photos/' || $1::text || '/master.webp', 'clear')`,
        [photo, people.uploader],
      );
    }
    try {
      for (const photo of extra.slice(0, REPORT_DAILY_LIMIT)) await report(db, people.one, photo);
      await expect(report(db, people.one, shots.clear)).rejects.toThrow(/daily report limit/);
      await report(db, people.two, shots.clear);
    } finally {
      await db.query(`delete from public.photos where id = any($1::uuid[])`, [extra]);
    }
  });

  it("allows no member to change or delete a report, and nothing at all to anon", async () => {
    await report(db, people.one, shots.clear);
    await expect(asMember(db, people.one, `update public.photo_reports set reason = 'other'`)).rejects.toThrow(/permission denied/);
    await expect(asMember(db, people.admin, `delete from public.photo_reports`)).rejects.toThrow(/permission denied/);
    await db.exec("begin; set local role anon");
    await expect(db.query(`select * from public.photo_reports`)).rejects.toThrow(/permission denied/);
    await db.exec("rollback");
  });
});

describe("who reads reports", () => {
  it("shows reports to admins only, never to members, the reporter or the uploader", async () => {
    await report(db, people.one, shots.clear);
    expect(await readReports(people.admin)).toEqual([{ reporter_id: people.one }]);
    for (const who of [people.one, people.two, people.uploader]) expect(await readReports(who)).toEqual([]);
  });

  it("shows which photographs reports held to admins only", async () => {
    for (const who of reporters) await report(db, who, shots.clear);
    const holds = async (who: string) => (await asMember(db, who, `select photo_id from public.photo_report_holds`)).rows;
    expect(await holds(people.admin)).toEqual([{ photo_id: shots.clear }]);
    for (const who of [people.one, people.uploader]) expect(await holds(who)).toEqual([]);
  });
});

describe("the auto-hold", () => {
  it(`holds a photograph once ${REPORT_HOLD_THRESHOLD} different members have an open report on it`, async () => {
    for (const who of reporters.slice(0, REPORT_HOLD_THRESHOLD - 1)) await report(db, who, shots.clear);
    expect(await statusOf(db, shots.clear)).toEqual({ s: "clear", removed: false });
    await report(db, reporters[REPORT_HOLD_THRESHOLD - 1] ?? people.three, shots.clear);
    expect(await statusOf(db, shots.clear)).toEqual({ s: "quarantined", removed: false });
    const seen = async (who: string) => (await asMember<{ id: string }>(db, who, `select id from public.photos where id = $1`, [shots.clear])).rows;
    expect(await seen(people.one)).toEqual([]);
    expect(await seen(people.uploader)).toHaveLength(1);
    expect(await seen(people.admin)).toHaveLength(1);
  });

  it("cannot be reached by one member alone, however they report", async () => {
    await report(db, people.one, shots.clear);
    await expect(report(db, people.one, shots.clear)).rejects.toThrow();
    expect(await statusOf(db, shots.clear)).toEqual({ s: "clear", removed: false });
  });

  it("tells every admin once on the first report and once when held, never naming the reporter", async () => {
    for (const who of reporters) await report(db, who, shots.clear);
    expect(await reportNotices(db)).toEqual([
      { user_id: people.admin, kind: NOTICE_KINDS.report, photo_id: shots.clear, actor_id: null },
      { user_id: people.admin2, kind: NOTICE_KINDS.report, photo_id: shots.clear, actor_id: null },
      { user_id: people.admin, kind: NOTICE_KINDS.reportHold, photo_id: shots.clear, actor_id: null },
      { user_id: people.admin2, kind: NOTICE_KINDS.reportHold, photo_id: shots.clear, actor_id: null },
    ].sort((a, b) => a.kind.localeCompare(b.kind) || a.user_id.localeCompare(b.user_id)));
    const members = await asMember(db, people.one, `select 1 from public.notifications where kind in ($1, $2)`, [
      NOTICE_KINDS.report,
      NOTICE_KINDS.reportHold,
    ]);
    expect(members.rows).toEqual([]);
  });
});

describe("resolving reports", () => {
  it("is for admins only", async () => {
    await report(db, people.one, shots.clear);
    for (const who of [people.one, people.uploader, people.pending]) {
      await expect(resolve(db, who, shots.clear, false)).rejects.toThrow(/Only an admin/);
    }
    expect(await openReports(db, shots.clear)).toBe(1);
  });

  it("Keep closes every open report and releases a photograph the reports held", async () => {
    for (const who of reporters) await report(db, who, shots.clear);
    expect((await resolve(db, people.admin, shots.clear, false)).rows[0]?.n).toBe(3);
    expect(await statusOf(db, shots.clear)).toEqual({ s: "clear", removed: false });
    expect(await openReports(db, shots.clear)).toBe(0);
    const closed = (await db.query<{ resolution: string; by: string }>(
      `select distinct resolution, resolved_by as by from public.photo_reports where photo_id = $1`,
      [shots.clear],
    )).rows;
    expect(closed).toEqual([{ resolution: "keep", by: people.admin }]);
  });

  it("Keep does not release a photograph held for another reason", async () => {
    await db.exec(`update public.photos set moderation_status = 'quarantined' where id = '${shots.second}'`);
    await report(db, people.one, shots.second).catch(() => undefined);
    await resolve(db, people.admin, shots.second, false);
    expect(await statusOf(db, shots.second)).toEqual({ s: "quarantined", removed: false });
  });

  it("counts new reports after a Keep from zero", async () => {
    for (const who of reporters) await report(db, who, shots.clear);
    await resolve(db, people.admin, shots.clear, false);
    await report(db, people.one, shots.clear);
    await report(db, people.two, shots.clear);
    expect(await statusOf(db, shots.clear)).toEqual({ s: "clear", removed: false });
    expect(await openReports(db, shots.clear)).toBe(2);
  });

  it("Remove removes the photograph and closes all its reports", async () => {
    await report(db, people.one, shots.clear);
    await report(db, people.two, shots.clear);
    expect((await resolve(db, people.admin, shots.clear, true)).rows[0]?.n).toBe(2);
    expect((await statusOf(db, shots.clear))?.removed).toBe(true);
    expect(await openReports(db, shots.clear)).toBe(0);
  });

  it("does nothing when there is no open report: Remove never removes an unreported photograph", async () => {
    expect((await resolve(db, people.admin, shots.second, true)).rows[0]?.n).toBe(0);
    expect(await statusOf(db, shots.second)).toEqual({ s: "clear", removed: false });
  });
});
