import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PHOTO_PAGE_MAX } from "./constants";
import {
  addLink,
  archiveOrder,
  asService,
  header,
  hashFor,
  listed,
  openShareWorld,
  people,
  resetShares,
  revoke,
  shots,
} from "./share-links-fixture";

// Phase 10: share links for one photograph, a batch, a member's own photographs or the whole archive. Only the server
// (the service role) reads them, and only by the hash of the token. Links never expire; revoking is the only end.
let db: PGlite;

beforeAll(async () => {
  db = await openShareWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await resetShares(db);
});

describe("each kind of link lists exactly its photographs, newest posted first", () => {
  it("a photo link lists that one photograph", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, kind: "photo", photo: shots.raviNew });
    expect(await listed(db, hashFor(1))).toEqual([shots.raviNew]);
  });

  it("a batch link lists every clear photograph of that batch, whoever posted it", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, kind: "batch", batch: 1998 });
    expect(await listed(db, hashFor(1))).toEqual([shots.raviNew, shots.miraIn1998, shots.raviOld]);
  });

  it("a member link lists only the sharer's own clear photographs", async () => {
    await addLink(db, { hash: hashFor(1), by: people.ravi, kind: "member" });
    await addLink(db, { hash: hashFor(2), by: people.mira, kind: "member" });
    expect(await listed(db, hashFor(1))).toEqual([shots.raviNew, shots.raviOld]);
    expect(await listed(db, hashFor(2))).toEqual([shots.miraIn2004, shots.miraIn1998]);
  });

  it("an archive link lists every clear photograph, including one with no batch year", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, kind: "archive" });
    expect(await listed(db, hashFor(1))).toEqual(archiveOrder);
  });

  it("pages by posted time and id, up to the Feed's page size, refusing a half cursor or a page out of range", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, kind: "archive" });
    const first = await asService<{ id: string; created_at: string }>(db, `select id, created_at from public.shared_photos($1, null, null, 2)`, [
      hashFor(1),
    ]);
    expect(first.rows.map((row) => row.id)).toEqual(archiveOrder.slice(0, 2));
    const last = first.rows[1];
    const next = await asService<{ id: string }>(db, `select id from public.shared_photos($1, $2, $3, 48)`, [hashFor(1), last?.created_at, last?.id]);
    expect(next.rows.map((row) => row.id)).toEqual(archiveOrder.slice(2));
    for (const limit of [0, PHOTO_PAGE_MAX + 1, null]) {
      await expect(asService(db, `select id from public.shared_photos($1, null, null, $2)`, [hashFor(1), limit])).rejects.toMatchObject({ code: "22023" });
    }
    await expect(asService(db, `select id from public.shared_photos($1, now(), null)`, [hashFor(1)])).rejects.toMatchObject({ code: "22023" });
  });
});

describe("the family side never reaches a held or removed photograph", () => {
  it("a photo link to a held, pending or removed photograph lists nothing", async () => {
    for (const [n, photo] of [shots.raviHeld, shots.miraPending, shots.raviRemoved].entries()) {
      await addLink(db, { hash: hashFor(n + 1), by: people.ravi, kind: "photo", photo });
      expect(await listed(db, hashFor(n + 1))).toEqual([]);
    }
  });

  it("a photograph held or removed after it was shared drops out on the very next request", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, kind: "photo", photo: shots.raviNew });
    await addLink(db, { hash: hashFor(2), by: people.mira, kind: "batch", batch: 1998 });
    await db.query(`update public.photos set moderation_status = 'quarantined' where id = $1`, [shots.raviNew]);
    await db.query(`update public.photos set deleted_at = now(), deleted_by = $2 where id = $1`, [shots.raviOld, people.ravi]);
    expect(await listed(db, hashFor(1))).toEqual([]);
    expect(await listed(db, hashFor(2))).toEqual([shots.miraIn1998]);
  });
});

describe("how a link ends", () => {
  it("still works after any amount of time: there is no expiry", async () => {
    await addLink(db, { hash: hashFor(1), by: people.ravi, kind: "member", createdAt: "1990-01-01T00:00:00Z" });
    expect(await listed(db, hashFor(1))).toEqual([shots.raviNew, shots.raviOld]);
    expect(await header(db, hashFor(1))).toHaveLength(1);
    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'share_links' order by ordinal_position`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      "id", "token_hash", "created_by", "kind", "photo_id", "batch_year", "created_at", "revoked_at",
    ]);
  });

  it("a revoked link lists nothing and has no header, on the very next request", async () => {
    await addLink(db, { hash: hashFor(1), by: people.ravi, kind: "archive" });
    expect(await listed(db, hashFor(1))).toHaveLength(archiveOrder.length);
    await revoke(db, hashFor(1));
    expect(await listed(db, hashFor(1))).toEqual([]);
    expect(await header(db, hashFor(1))).toEqual([]);
  });

  it("a sharer who is no longer vouched lists nothing, while vouching is on", async () => {
    await addLink(db, { hash: hashFor(1), by: people.leaver, kind: "archive" });
    await db.query(`update public.profiles set status = 'pending' where id = $1`, [people.leaver]);
    expect(await listed(db, hashFor(1))).toEqual([]);
    expect(await header(db, hashFor(1))).toEqual([]);
    await db.exec(`update public.app_flags set enabled = false where key = 'vouching'`);
    expect(await listed(db, hashFor(1))).toEqual(archiveOrder);
  });

  it("goes with the sharer's account, and with the photograph it shares", async () => {
    await addLink(db, { hash: hashFor(1), by: people.leaver, kind: "archive" });
    await addLink(db, { hash: hashFor(2), by: people.mira, kind: "photo", photo: shots.noYear });
    await db.exec("begin");
    try {
      await db.query(`delete from public.profiles where id = $1`, [people.leaver]);
      await db.query(`delete from public.photos where id = $1`, [shots.noYear]);
      expect((await db.query(`select 1 from public.share_links`)).rows).toEqual([]);
    } finally {
      await db.exec("rollback");
    }
  });

  it("an unknown hash lists nothing and has no header", async () => {
    expect(await listed(db, hashFor(99))).toEqual([]);
    expect(await header(db, hashFor(99))).toEqual([]);
  });
});

describe("the header", () => {
  it("returns only the sharer's name and pass-out year, the kind and the batch year", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, kind: "batch", batch: 1998 });
    await addLink(db, { hash: hashFor(2), by: people.ravi, kind: "photo", photo: shots.raviNew });
    expect(await header(db, hashFor(1))).toEqual([{ sharer_username: "Mira", sharer_passout_year: 2004, kind: "batch", batch_year: 1998 }]);
    expect(await header(db, hashFor(2))).toEqual([{ sharer_username: "Ravi", sharer_passout_year: 1998, kind: "photo", batch_year: null }]);
  });

  it("never returns a school number or an id: neither function has such a column", async () => {
    const { rows } = await db.query<{ proname: string; columns: string[] }>(
      `select proname, proargnames[pronargs + 1 :] as columns from pg_proc
       where pronamespace = 'public'::regnamespace and proname in ('share_link_header', 'shared_photos') order by proname collate "C"`,
    );
    expect(rows).toEqual([
      { proname: "share_link_header", columns: ["sharer_username", "sharer_passout_year", "kind", "batch_year"] },
      {
        proname: "shared_photos",
        columns: [
          "id", "uploader_username", "capture_year", "capture_on", "decade", "batch_year", "house", "occasion",
          "occasion_note", "created_at", "tagged_usernames",
        ],
      },
    ]);
  });

  it("the shared photograph carries tagged names, never school numbers", async () => {
    await addLink(db, { hash: hashFor(1), by: people.ravi, kind: "photo", photo: shots.raviNew });
    const { rows } = await asService(db, `select * from public.shared_photos($1)`, [hashFor(1)]);
    expect(rows).toEqual([expect.objectContaining({ id: shots.raviNew, uploader_username: "Ravi", tagged_usernames: ["Mira"] })]);
    expect(JSON.stringify(rows)).not.toMatch(/500[1-5]/);
  });
});

describe("what the table allows", () => {
  const refused = async (link: Parameters<typeof addLink>[1], code: string) =>
    expect(addLink(db, link)).rejects.toMatchObject({ code });

  it("one live link per member and target; revoking frees the target for a new one", async () => {
    await addLink(db, { hash: hashFor(1), by: people.ravi, kind: "batch", batch: 1998 });
    await refused({ hash: hashFor(2), by: people.ravi, kind: "batch", batch: 1998 }, "23505");
    await addLink(db, { hash: hashFor(3), by: people.mira, kind: "batch", batch: 1998 });
    await addLink(db, { hash: hashFor(4), by: people.ravi, kind: "batch", batch: 2004 });
    await addLink(db, { hash: hashFor(5), by: people.ravi, kind: "archive" });
    await refused({ hash: hashFor(6), by: people.ravi, kind: "archive" }, "23505");
    await addLink(db, { hash: hashFor(7), by: people.ravi, kind: "member" });
    await refused({ hash: hashFor(8), by: people.ravi, kind: "member" }, "23505");
    await addLink(db, { hash: hashFor(9), by: people.ravi, kind: "photo", photo: shots.raviNew });
    await refused({ hash: hashFor(10), by: people.ravi, kind: "photo", photo: shots.raviNew }, "23505");
    await revoke(db, hashFor(1));
    await addLink(db, { hash: hashFor(11), by: people.ravi, kind: "batch", batch: 1998 });
  });

  it("each kind has exactly its own target", async () => {
    await refused({ hash: hashFor(1), by: people.ravi, kind: "photo" }, "23514");
    await refused({ hash: hashFor(1), by: people.ravi, kind: "photo", photo: shots.raviNew, batch: 1998 }, "23514");
    await refused({ hash: hashFor(1), by: people.ravi, kind: "batch" }, "23514");
    await refused({ hash: hashFor(1), by: people.ravi, kind: "batch", batch: 1998, photo: shots.raviNew }, "23514");
    await refused({ hash: hashFor(1), by: people.ravi, kind: "member", batch: 1998 }, "23514");
    await refused({ hash: hashFor(1), by: people.ravi, kind: "archive", photo: shots.raviNew }, "23514");
    await refused({ hash: hashFor(1), by: people.ravi, kind: "batch", batch: 1900 }, "23514");
  });

  it("stores only a 64-character lower-case hex hash, each one once", async () => {
    await refused({ hash: "not-a-hash", by: people.ravi, kind: "archive" }, "23514");
    await refused({ hash: "AB".repeat(32), by: people.ravi, kind: "archive" }, "23514");
    await addLink(db, { hash: hashFor(1), by: people.ravi, kind: "archive" });
    await refused({ hash: hashFor(1), by: people.mira, kind: "archive" }, "23505");
  });
});
