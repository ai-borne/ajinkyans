import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Profile } from "@ajinkyans/core";
import { profileFields, profileFormValues, sameProfileFields } from "./profile-fields.ts";

const PROFILE = {
  id: "m1",
  username: "Asha",
  school_number: "1204",
  joining_year: 1991,
  passout_year: 1998,
  junior_house: null,
  senior_house: null,
  girls_hostel: true,
  city: "Satara",
  profession: null,
} as Profile;

const filledIn = (values: Record<string, string | null>) => profileFields((name) => values[name] ?? null);

describe("profile fields", () => {
  it("read back exactly what the form was filled with, so a form nobody touched has nothing to save", () => {
    const fields = filledIn(profileFormValues(PROFILE));
    assert.deepEqual(fields, {
      username: "Asha",
      joiningYear: 1991,
      passoutYear: 1998,
      juniorHouse: null,
      seniorHouse: null,
      girlsHostel: true,
      city: "Satara",
      profession: null,
    });
    assert.equal(sameProfileFields(fields, filledIn(profileFormValues(PROFILE))), true);
  });

  it("see a change in any one field, and none once it is put back", () => {
    const values = profileFormValues(PROFILE);
    const saved = filledIn(values);
    const changes = { username: "Asha P", joiningYear: "", passoutYear: "1999", juniorHouse: "nehru", seniorHouse: "shivaji", girlsHostel: null, city: "Pune", profession: "Doctor" };
    assert.deepEqual(Object.keys(changes).sort(), Object.keys(values).sort());
    for (const [name, value] of Object.entries(changes)) {
      assert.equal(sameProfileFields(saved, filledIn({ ...values, [name]: value })), false, name);
    }
  });

  it("do not count spaces round a word, or an empty box that was empty before, as a change", () => {
    const values = profileFormValues(PROFILE);
    assert.equal(sameProfileFields(filledIn(values), filledIn({ ...values, username: " Asha ", city: "Satara ", profession: "  " })), true);
  });
});
