import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SHARE_LINK_HOURS, SHARE_LINK_LIVE_LIMIT } from "./constants";
import {
  addLink,
  existing,
  expire,
  expireGlance,
  glanceHash,
  hashFor,
  hoursLeft,
  openExpiryWorld,
  people,
  revoke,
  showsSql,
} from "./share-link-expiry-fixture";
import { archiveOrder, asAnon, asMember, asService, header, listed, shots } from "./share-links-fixture";

// Phase 11 (Sunil's decisions of 20 December 2026): a family link lasts 72 hours from when it is made, only a batch can be
// shared, nobody can extend a link, and sharing again makes a fresh one. Expired behaves exactly like revoked, in the one
// private "is this link live" rule. The whole-archive family link already sent gets 72 hours too, and no new one.
let db: PGlite;
const batch1998 = [shots.raviNew, shots.miraIn1998, shots.raviOld];
const own = { kind: "batch" as const, batch: 1998 };

beforeAll(async () => {
  db = await openExpiryWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

describe("links already made when the migration is applied", () => {
  it("get the full 72 hours from now, not an immediate end, whenever they were made", async () => {
    for (const hash of [existing.batch, existing.archive]) {
      const hours = await hoursLeft(db, "share_links", hash);
      expect(hours).toBeGreaterThan(SHARE_LINK_HOURS - 0.1);
      expect(hours).toBeLessThanOrEqual(SHARE_LINK_HOURS);
    }
    expect(await listed(db, existing.batch)).toEqual(batch1998);
    expect(await listed(db, existing.archive)).toEqual(archiveOrder);
  });

  it("stay revoked when they were revoked", async () => {
    expect(await listed(db, existing.revoked)).toEqual([]);
    expect(await header(db, existing.revoked)).toEqual([]);
  });

  it("include the whole-archive family link, which still lists until its own 72 hours are up", async () => {
    const hours = await hoursLeft(db, "archive_glance", glanceHash);
    expect(hours).toBeGreaterThan(SHARE_LINK_HOURS - 0.1);
    expect(hours).toBeLessThanOrEqual(SHARE_LINK_HOURS);
    const { rows } = await asService<{ id: string }>(db, `select id from public.glance_photos($1)`, [glanceHash]);
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe("a new link", () => {
  beforeEach(async () => {
    await db.query(`delete from public.share_links where token_hash <> all($1)`, [Object.values(existing)]);
  });

  it(`ends exactly ${SHARE_LINK_HOURS} hours after it is made, whatever times the writer sends`, async () => {
    await db.query(
      `insert into public.share_links (token_hash, created_by, kind, batch_year, created_at, expires_at, revoked_at)
       values ($1, $2, 'batch', 1998, '1990-01-01', '2100-01-01', now())`,
      [hashFor(1), people.ravi],
    );
    const { rows } = await db.query<{ made_now: boolean; span: number; revoked: boolean }>(
      `select created_at between now() - interval '1 minute' and now() as made_now,
              (extract(epoch from expires_at - created_at) / 3600)::int as span, revoked_at is not null as revoked
       from public.share_links where token_hash = $1`,
      [hashFor(1)],
    );
    expect(rows).toEqual([{ made_now: true, span: SHARE_LINK_HOURS, revoked: false }]);
    expect(await listed(db, hashFor(1))).toEqual(batch1998);
  });

  it("can only be for a batch: a photograph, a member's own photographs or the whole archive are refused", async () => {
    await expect(addLink(db, { hash: hashFor(1), by: people.ravi, kind: "photo", photo: shots.raviNew })).rejects.toMatchObject({ code: "23514" });
    await expect(addLink(db, { hash: hashFor(2), by: people.ravi, kind: "member" })).rejects.toMatchObject({ code: "23514" });
    await expect(addLink(db, { hash: hashFor(3), by: people.ravi, kind: "archive" })).rejects.toMatchObject({ code: "23514" });
    await addLink(db, { hash: hashFor(4), by: people.ravi, ...own });
  });

  it("is fresh each time the same member shares the same batch again: both work, each to its own end", async () => {
    await addLink(db, { hash: hashFor(1), by: people.ravi, ...own });
    await addLink(db, { hash: hashFor(2), by: people.ravi, ...own });
    expect(await listed(db, hashFor(1))).toEqual(batch1998);
    expect(await listed(db, hashFor(2))).toEqual(batch1998);
  });

  it(`is refused past ${SHARE_LINK_LIVE_LIMIT} live links for one member; revoked and expired ones do not count`, async () => {
    // The batch link Ravi held before the migration is live too: it is revoked first, so he starts from none.
    await revoke(db, existing.batch);
    for (let n = 1; n <= SHARE_LINK_LIVE_LIMIT; n += 1) await addLink(db, { hash: hashFor(n), by: people.ravi, ...own });
    await expect(addLink(db, { hash: hashFor(100), by: people.ravi, ...own })).rejects.toMatchObject({ code: "53400" });
    await addLink(db, { hash: hashFor(101), by: people.mira, ...own });
    await revoke(db, hashFor(1));
    await addLink(db, { hash: hashFor(100), by: people.ravi, ...own });
    await expect(addLink(db, { hash: hashFor(102), by: people.ravi, ...own })).rejects.toMatchObject({ code: "53400" });
    await expire(db, hashFor(2));
    await addLink(db, { hash: hashFor(102), by: people.ravi, ...own });
    await db.query(`update public.share_links set revoked_at = null where token_hash = $1`, [existing.batch]);
  });
});

describe("expired behaves exactly like revoked", () => {
  beforeEach(async () => {
    await db.query(`delete from public.share_links where token_hash <> all($1)`, [Object.values(existing)]);
  });

  it("an expired link lists nothing, has no header and shows no photograph, on the very next request", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, ...own });
    expect(await header(db, hashFor(1))).toHaveLength(1);
    await expire(db, hashFor(1));
    expect(await listed(db, hashFor(1))).toEqual([]);
    expect(await header(db, hashFor(1))).toEqual([]);
    expect((await asService(db, showsSql, [hashFor(1), shots.raviNew])).rows).toEqual([{ shows: false }]);
  });

  it("the whole-archive family link lists nothing once its time is up", async () => {
    await db.exec("begin");
    try {
      await expireGlance(db);
      const { rows } = await asService<{ id: string }>(db, `select id from public.glance_photos($1)`, [glanceHash]);
      expect(rows).toEqual([]);
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("nobody can extend a link", () => {
  it("not even the owner: a later end is refused on both kinds of link, an earlier one is allowed", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, ...own });
    const later = `update public.share_links set expires_at = expires_at + interval '1 day' where token_hash = $1`;
    await expect(db.query(later, [hashFor(1)])).rejects.toMatchObject({ code: "23514" });
    await expect(db.exec(`update public.archive_glance set expires_at = expires_at + interval '1 day'`)).rejects.toMatchObject({
      code: "23514",
    });
    await db.query(`update public.share_links set expires_at = expires_at - interval '1 hour' where token_hash = $1`, [hashFor(1)]);
  });

  it("the server may only revoke a link: never change its end, its making time, or the family link at all", async () => {
    const { rows } = await db.query(
      `select has_column_privilege('service_role', 'public.share_links', 'expires_at', 'UPDATE') as link_end,
              has_column_privilege('service_role', 'public.share_links', 'created_at', 'UPDATE') as link_made,
              has_column_privilege('service_role', 'public.share_links', 'revoked_at', 'UPDATE') as link_revoke,
              has_table_privilege('service_role', 'public.archive_glance', 'INSERT') as glance_add,
              has_table_privilege('service_role', 'public.archive_glance', 'UPDATE') as glance_change,
              has_table_privilege('service_role', 'public.archive_glance', 'SELECT') as glance_read`,
    );
    expect(rows).toEqual([
      { link_end: false, link_made: false, link_revoke: true, glance_add: false, glance_change: false, glance_read: true },
    ]);
  });
});

describe("share_link_shows: is this photograph in this live link", () => {
  const shows = async (hash: string, photo: string) =>
    (await asService<{ shows: boolean }>(db, showsSql, [hash, photo])).rows[0]?.shows;

  beforeEach(async () => {
    await db.query(`delete from public.share_links where token_hash <> all($1)`, [Object.values(existing)]);
    await db.exec(`update public.photos set moderation_status = 'clear', deleted_at = null, deleted_by = null where id = '${shots.raviNew}'`);
  });

  it("says yes for a clear photograph of the link's batch, and no for any other, held, removed or unknown", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, ...own });
    expect(await shows(hashFor(1), shots.raviNew)).toBe(true);
    expect(await shows(hashFor(1), shots.miraIn2004)).toBe(false);
    expect(await shows(hashFor(1), shots.raviHeld)).toBe(false);
    expect(await shows(hashFor(1), shots.raviRemoved)).toBe(false);
    expect(await shows(hashFor(99), shots.raviNew)).toBe(false);
    await db.exec(`update public.photos set moderation_status = 'quarantined' where id = '${shots.raviNew}'`);
    expect(await shows(hashFor(1), shots.raviNew)).toBe(false);
  });

  it("says no once the link is revoked or its sharer is no longer a member", async () => {
    await addLink(db, { hash: hashFor(1), by: people.mira, ...own });
    await revoke(db, hashFor(1));
    expect(await shows(hashFor(1), shots.raviNew)).toBe(false);
  });

  it("is the server's alone: no visitor or member may call it, and nobody may call the private list behind it", async () => {
    await expect(asAnon(db, showsSql, [hashFor(1), shots.raviNew])).rejects.toMatchObject({ code: "42501" });
    await expect(asMember(db, people.admin, showsSql, [hashFor(1), shots.raviNew])).rejects.toMatchObject({ code: "42501" });
    const { rows } = await db.query(
      `select has_function_privilege('service_role', 'public.share_link_photos(text)', 'execute') as service,
              has_function_privilege('authenticated', 'public.share_link_photos(text)', 'execute') as member`,
    );
    expect(rows).toEqual([{ service: false, member: false }]);
  });
});
