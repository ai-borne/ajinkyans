import { describe, expect, it } from "vitest";
import { API_ROLES, AUDITED_TABLES, COLUMNS, NEEDED_RIGHTS, SERVER_ONLY_TABLES, expectedRights } from "./base-table-rights";

// The audit itself: it names only real columns, gives visitors nothing, and is read the way Postgres writes rights.
describe("the audit of the five oldest tables", () => {
  it("names only columns the tables have", () => {
    for (const table of AUDITED_TABLES) {
      for (const role of API_ROLES) {
        for (const columns of Object.values(NEEDED_RIGHTS[table][role] ?? {}).filter(Array.isArray)) {
          expect(COLUMNS[table]).toEqual(expect.arrayContaining([...columns]));
        }
      }
    }
  });

  it("gives visitors (anon) nothing on any of them", () => {
    for (const table of AUDITED_TABLES) expect(NEEDED_RIGHTS[table].anon).toBeUndefined();
  });

  it("gives nobody anything on vouches, which only vouch_for touches", () => {
    expect(expectedRights("vouches")).toBe(" | ");
  });

  it("writes a column's rights as add, read, change, and the roles in name order", () => {
    const photos = expectedRights("photos");
    expect(photos.startsWith(" | ")).toBe(true);
    expect(photos).toContain("moderation_status authenticated=arw moderation_status service_role=rw");
    expect(photos).toContain("upload_key authenticated=ar");
    expect(photos).toContain("deleted_by authenticated=r ");
    expect(photos).not.toContain("deleted_by authenticated=rw");
  });

  it("lists columns in the order Postgres sorts names", () => {
    const columns = expectedRights("photos").slice(3).split(" ").filter((_, index) => index % 2 === 0);
    expect(columns).toEqual([...columns].sort());
  });
});

// The cleanup phase (20261221180000_privilege_tidy.sql): the two tables only the server side ever touches.
describe("the audit of the switches and the family-link guesses", () => {
  it("covers app_flags and glance_guesses, and gives members nothing on either", () => {
    expect([...SERVER_ONLY_TABLES]).toEqual(["app_flags", "glance_guesses"]);
    for (const table of SERVER_ONLY_TABLES) expect(NEEDED_RIGHTS[table].authenticated).toBeUndefined();
  });

  it("gives nobody anything on app_flags, which only vouching_enabled() reads, as the owner", () => {
    expect(expectedRights("app_flags")).toBe(" | ");
  });

  it("gives the server only what the family-link entry does: read two columns, add one, remove old guesses", () => {
    expect(expectedRights("glance_guesses")).toBe("service_role=d | client_hash service_role=ar created_at service_role=r");
  });
});
