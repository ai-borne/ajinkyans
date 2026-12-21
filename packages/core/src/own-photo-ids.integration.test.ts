import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { miraRemoved, people, shots } from "./account-deletion-fixture";
import { allPostedBy, openOwnIdsWorld, ownIdsSql, shapeSql } from "./own-photo-ids-fixture";
import { refusal, runAs, type Caller } from "./public-counts-fixture";

// Phase 15b: account deletion deletes the files of every photograph the member posted, held and removed ones too. Their
// own session cannot read those rows, so own_photo_ids() lists them, for the signed-in member only.
let db: PGlite;

beforeAll(async () => {
  db = await openOwnIdsWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

type Row = { id: string };

describe("own_photo_ids()", () => {
  it("gives the signed-in member the id of every photograph they posted, held and removed ones included, in id order", async () => {
    for (const [as, who] of [["uploader", people.ravi], ["member", people.mira], ["admin", people.admin]] as const) {
      const rows = await runAs<Row>(db, as, ownIdsSql);
      expect({ as, rows }).toEqual({ as, rows: await allPostedBy(db, who) });
    }
    const ravis = (await runAs<Row>(db, "uploader", ownIdsSql)).map((row) => row.id);
    expect(ravis).toEqual(expect.arrayContaining([shots.raviHeld, shots.raviRemoved]));
    expect((await runAs<Row>(db, "member", ownIdsSql)).map((row) => row.id)).toContain(miraRemoved);
  });

  it("lists more than the member's own session may read, which is why it is needed", async () => {
    const seen = await runAs<Row>(db, "uploader", `select id from public.photos where uploader_id = auth.uid()`);
    const listed = await runAs<Row>(db, "uploader", ownIdsSql);
    expect(listed.length).toBeGreaterThan(seen.length);
  });

  it("never lists anyone else's photograph", async () => {
    const ravis = new Set((await allPostedBy(db, people.ravi)).map((row) => row.id));
    for (const as of ["member", "admin", "pending", "newcomer", "formerCaptain"] as const satisfies readonly Caller[]) {
      const rows = await runAs<Row>(db, as, ownIdsSql);
      expect({ as, others: rows.filter((row) => ravis.has(row.id)) }).toEqual({ as, others: [] });
    }
  });

  it("gives nothing to a member who posted nothing, or who has no profile yet", async () => {
    expect(await runAs<Row>(db, "pending", ownIdsSql)).toEqual([]);
    expect(await runAs<Row>(db, "newcomer", ownIdsSql)).toEqual([]);
  });

  it("is refused to a visitor and to the server's key, and takes no argument to ask about someone else", async () => {
    expect(await refusal(db, "visitor", ownIdsSql)).toBe("42501");
    expect(await refusal(db, "server", ownIdsSql)).toBe("42501");
    expect(await refusal(db, "admin", `select * from public.own_photo_ids('${people.ravi}')`)).toBe("42883");
  });

  it("only reads: running as its owner, it changes nothing and runs with an empty search_path", async () => {
    expect((await db.query(shapeSql)).rows).toEqual([
      {
        definer: true,
        volatility: "s",
        config: ['search_path=""'],
        args: "",
        result: "TABLE(id uuid)",
        anon: false,
        member: true,
        service: false,
      },
    ]);
  });
});
