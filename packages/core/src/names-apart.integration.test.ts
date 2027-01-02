import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB_ERROR_CODES, RESERVED_NAME_WORDS } from "./constants";
import { limits, openLimitWorld, people } from "./daily-limits-fixture";
import { actAs, callers, codeOf, story, type Caller } from "./posts-fixture";
import { rowsOf } from "./remove-tags-fixture";

// Members tell each other apart by name, so a name that only looks different is the same one, and a name that speaks for the archive is an
// admin's. Asked straight of the database, the way any form or request in the end does.
let before: PGlite;
let db: PGlite;
beforeAll(async () => {
  [before, db] = await Promise.all([openLimitWorld("before"), openLimitWorld("migrated")]);
}, 180_000);
afterAll(async () => {
  await Promise.all([before, db].map((world) => world?.close()));
});
const quoted = (name: string) => name.replaceAll("'", "''");
const rename = (as: "member" | "uploader" | "admin", name: string) => `update public.profiles set username = '${quoted(name)}' where id = '${callers[as]}'`;
const join = (name: string) =>
  `insert into public.profiles (id, username, school_number, passout_year, status, role) values ('${callers.newcomer}', '${quoted(name)}', '7001', 2001, 'pending', 'alumnus')`;
/** What the database says, and nothing kept. */
const says = async (as: Caller, sql: string) => {
  await db.exec("savepoint asked");
  try {
    return await codeOf(actAs(db, as, sql));
  } finally {
    await db.exec("rollback to savepoint asked");
  }
};
/** A name saved before the rule was there. */
const old = (member: string, name: string) =>
  `alter table public.profiles disable trigger profiles_own_name; update public.profiles set username = '${quoted(name)}' where id = '${member}'; alter table public.profiles enable trigger profiles_own_name;`;
const { duplicate: TAKEN, nameReserved: RESERVED } = DB_ERROR_CODES;

describe("a name that looks like one that is taken", () => {
  const same = ["Asha Patil", "ASHA PATIL", "Asha-Patil", "Asha.Patil", "AshaPatil", "Asha Patil.", "Asha - Patil", "a.s.h.a patil"];

  it.each(same)("%s is refused, in Settings and on joining", async (name) => {
    await story(db, async () => {
      await db.exec(old(people.ravi, "Asha Patil"));
      expect(await says("member", rename("member", name))).toBe(TAKEN);
      expect(await says("newcomer", join(name))).toBe(TAKEN);
      expect(await says("admin", rename("admin", name))).toBe(TAKEN);
    });
  });

  it("says that it is the name, so the form can say it too", async () => {
    await story(db, async () => {
      await db.exec(old(people.ravi, "Asha Patil"));
      await expect(actAs(db, "member", rename("member", "Asha-Patil"))).rejects.toThrow(/username/);
    });
  });

  it.each(["Asha Patil 1998", "Asha R Patil", "Ash Patil", "Asha Patel"])("%s is another name", async (name) => {
    await story(db, async () => {
      await db.exec(old(people.ravi, "Asha Patil"));
      expect(await says("member", rename("member", name))).toBe("ran");
      expect(await says("newcomer", join(name))).toBe("ran");
    });
  });

  it("does not stand in the way of a member writing their own name another way", async () => {
    await story(db, async () => {
      await db.exec(old(people.mira, "Asha Patil"));
      expect(await says("member", rename("member", "Asha-Patil"))).toBe("ran");
    });
  });

  it("asks one at a time for the same name, so two who join together cannot both have it", async () => {
    await story(db, async () => {
      await actAs(db, "member", rename("member", "Asha Patil"));
      const locks = "select objid from pg_locks where locktype = 'advisory' and granted";
      expect(await rowsOf(db, locks)).toHaveLength(1);
      await actAs(db, "member", rename("member", "Asha-Patil"));
      expect(await rowsOf(db, locks)).toHaveLength(1);
    });
    const body = limits.up.slice(limits.up.indexOf("function public.guard_name("));
    expect(body.indexOf("from public.profiles")).toBeGreaterThan(body.indexOf("pg_advisory_xact_lock"));
  });
});

describe("a name that speaks for the archive", () => {
  it.each([...RESERVED_NAME_WORDS.flatMap((word) => [word, word.toUpperCase(), `The ${word}`, `${word}-Team`, `${word}.Asha`, `${word}1`, `${word}'s`]), "A.d.m.i.n", "Sup port"])("%s is an admin's alone", async (name) => {
    await story(db, async () => {
      await db.exec(old(people.admin, "Somebody"));
      expect(await says("member", rename("member", name))).toBe(RESERVED);
      expect(await says("newcomer", join(name))).toBe(RESERVED);
      expect(await says("admin", rename("admin", name))).toBe("ran");
    });
  });

  it.each(["Badminton Asha", "Supporter Asha", "Asha Founderson", "Ajinkya Rane", "Admiral Asha"])("%s only has the letters in it, and is fine", async (name) => {
    await story(db, async () => {
      expect(await says("member", rename("member", name))).toBe("ran");
    });
  });
});

describe("the names that are there already", () => {
  it("are not changed, and their members save the rest of their profile as before", async () => {
    await story(before, async () => {
      await before.exec(`update public.profiles set username = 'Asha Patil' where id = '${people.ravi}'; update public.profiles set username = 'Asha.Patil' where id = '${people.mira}'; update public.profiles set username = 'Support Team' where id = '${people.leaver}';`);
      const names = "select id, username from public.profiles order by id";
      const was = await rowsOf(before, names);
      await before.exec(limits.up);
      expect(await rowsOf(before, names)).toEqual(was);
      await actAs(before, "member", `update public.profiles set username = 'Asha.Patil', city = 'Satara' where id = '${people.mira}'`);
      expect(await rowsOf(before, `select city from public.profiles where id = '${people.mira}'`)).toEqual([{ city: "Satara" }]);
      await before.exec(`update public.profiles set username = 'Support Team', city = 'Pune' where id = '${people.leaver}'`);
    });
  });
});

it("the words are the app's own, and so is the code", () => {
  expect(limits.up).toContain(`'(${RESERVED_NAME_WORDS.map((word) => word.toLowerCase()).join("|")})'`);
  expect(limits.up).toContain(`errcode = '${RESERVED}'`);
});
