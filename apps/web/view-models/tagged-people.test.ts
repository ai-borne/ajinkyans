import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { taggedPeople } from "./tagged-people.ts";

const tag = (id: string, name: string, own = false) => ({ id, name, own });
const mira = tag("t1", "Mira", true);
const number = tag("t2", "1204");

describe("who is tagged, and which tags have a remove button", () => {
  it("keeps apart what the member may remove and what they may not", () => {
    assert.deepEqual(taggedPeople(["1204", "Anil", "Mira"], [number, mira], []), { others: ["Anil"], removable: [number, mira] });
    assert.deepEqual(taggedPeople(["Anil"], [], []), { others: ["Anil"], removable: [] });
  });

  it("offers no button for a tag the photograph's list does not have", () => {
    assert.deepEqual(taggedPeople(["Anil"], [number], []), { others: ["Anil"], removable: [] });
  });

  it("gives a button to one of two members with one name, and leaves the other standing", () => {
    assert.deepEqual(taggedPeople(["Mira", "Mira"], [mira], []), { others: ["Mira"], removable: [mira] });
  });

  it("leaves out a tag that was just taken off, before either list has been read again, and after only one has", () => {
    assert.deepEqual(taggedPeople(["1204", "Mira"], [number, mira], [number]), { others: [], removable: [mira] });
    assert.deepEqual(taggedPeople(["1204", "Mira"], [mira], [number]), { others: [], removable: [mira] });
    assert.deepEqual(taggedPeople(["Mira"], [number, mira], [number]), { others: [], removable: [mira] });
  });

  it("shows a member who took their tag off and put it back, though the list looks as it did before", () => {
    const again = tag("t3", "Mira", true);
    assert.deepEqual(taggedPeople(["Mira"], [again], [mira]), { others: [], removable: [again] });
  });
});
