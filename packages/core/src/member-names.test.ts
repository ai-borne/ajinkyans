import { describe, expect, it } from "vitest";
import { fakeCoreClient as fake, plainFailures } from "./fake-core-client";
import { fetchMemberNames } from "./member-names";

const meera = "22222222-2222-4222-8222-222222222222";
const vikram = "33333333-3333-4333-8333-333333333333";

describe("fetchMemberNames", () => {
  it("reads only the id and name of each member asked about, each once, through the member's own session", async () => {
    const database = fake({ data: [{ id: meera, username: "Meera" }, { id: vikram, username: "Vikram" }] });
    expect(await fetchMemberNames(database.client, [meera, vikram, meera])).toEqual(
      new Map([
        [meera, "Meera"],
        [vikram, "Vikram"],
      ]),
    );
    expect(database.asked).toEqual([
      ["from", "profiles"],
      ["select", "id, username"],
      ["in", "id", [meera, vikram]],
    ]);
  });

  it("asks nothing when there is nobody to name", async () => {
    const database = fake({ data: [] });
    expect(await fetchMemberNames(database.client, [])).toEqual(new Map());
    expect(database.asked).toEqual([]);
  });

  it("knows no names when the names cannot be read, so a screen falls back to its own stand-in", async () => {
    for (const answer of plainFailures) expect(await fetchMemberNames(fake(answer).client, [meera])).toEqual(new Map());
  });
});
