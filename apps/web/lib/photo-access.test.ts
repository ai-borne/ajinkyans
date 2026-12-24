import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { canDeletePhoto, canRemovePost } from "./photo-access.ts";

describe("photograph removal", () => {
  it("is offered to an admin", () => {
    assert.equal(canDeletePhoto("admin"), true);
  });

  it("is offered to no other role the database lists, a retired one included, nor to an odd or empty one", () => {
    for (const role of [...profileRoles.filter((value) => value !== "admin"), "", "founder", "Admin"]) {
      assert.equal(canDeletePhoto(role), false, role);
    }
  });
});

describe("post removal", () => {
  it("is offered to the member who added it, however many photographs it has, and to nobody else", () => {
    for (const count of [1, 5]) {
      assert.equal(canRemovePost({ own: true, admin: false, count }), true);
      assert.equal(canRemovePost({ own: false, admin: false, count }), false);
    }
  });

  it("is offered to an admin only when it is more than the one photograph they can already remove", () => {
    for (const own of [true, false]) {
      assert.equal(canRemovePost({ own, admin: true, count: 5 }), true);
      assert.equal(canRemovePost({ own, admin: true, count: 1 }), false);
    }
  });
});
