import { describe, expect, it } from "vitest";
import { API_ROLES, BASE_TABLES, COLUMNS, NEEDED_RIGHTS, expectedRights } from "./base-table-rights";

// The audit itself: it names only real columns, gives visitors nothing, and is read the way Postgres writes rights.
describe("the audit of the five oldest tables", () => {
  it("names only columns the tables have", () => {
    for (const table of BASE_TABLES) {
      for (const role of API_ROLES) {
        for (const columns of Object.values(NEEDED_RIGHTS[table][role] ?? {})) {
          expect(COLUMNS[table]).toEqual(expect.arrayContaining([...columns]));
        }
      }
    }
  });

  it("gives visitors (anon) nothing on any of them", () => {
    for (const table of BASE_TABLES) expect(NEEDED_RIGHTS[table].anon).toBeUndefined();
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
