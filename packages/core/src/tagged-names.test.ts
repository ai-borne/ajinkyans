import { describe, expect, it } from "vitest";
import type { CoreClient } from "./queries";
import { fetchTaggedNames } from "./tagged-names";

type Answer = { data?: unknown; error?: unknown } | "throws";

// A stand-in for supabase-js that answers each table with what it is given and records which tables were read.
function fake(answers: Record<string, Answer>) {
  const tables: string[] = [];
  const client = {
    from: (table: string) => {
      tables.push(table);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "in"]) builder[method] = () => builder;
      builder.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
        const answer = answers[table] ?? { data: [] };
        if (answer === "throws") return reject(new Error("network"));
        return resolve({ data: answer.data ?? null, error: answer.error ?? null });
      };
      return builder;
    },
  };
  return { client: client as unknown as CoreClient, tables };
}

const tags = [
  { photo_id: "p1", school_number: "1204" },
  { photo_id: "p1", school_number: "1188" },
  { photo_id: "p2", school_number: "1204" },
  { photo_id: "p2", school_number: "9999" },
];
const people = [
  { school_number: "1204", username: "Vikram" },
  { school_number: "1188", username: "Asha" },
];

describe("fetchTaggedNames", () => {
  it("gives each photograph its tagged members' names in name order, leaving out a number no member has", async () => {
    const { client } = fake({ photo_tags: { data: tags }, profiles: { data: people } });
    const names = await fetchTaggedNames(client, ["p1", "p2"]);
    expect(names.get("p1")).toEqual(["Asha", "Vikram"]);
    expect(names.get("p2")).toEqual(["Vikram"]);
  });

  it("reads nothing at all for no photographs", async () => {
    const { client, tables } = fake({});
    expect((await fetchTaggedNames(client, [])).size).toBe(0);
    expect(tables).toEqual([]);
  });

  it("gives no names, rather than failing, when either read fails", async () => {
    const failures: Record<string, Answer>[] = [{ photo_tags: "throws" }, { photo_tags: { data: tags }, profiles: { error: { message: "denied" } } }];
    for (const answers of failures) {
      const { client } = fake(answers);
      expect((await fetchTaggedNames(client, ["p1"])).size).toBe(0);
    }
  });
});
