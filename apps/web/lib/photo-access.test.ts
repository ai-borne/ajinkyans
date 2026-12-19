import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { profileRoles } from "@ajinkyans/core";
import { canDeletePhoto } from "./photo-access.ts";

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
