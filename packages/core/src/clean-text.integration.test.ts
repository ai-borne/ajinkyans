import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { people } from "./base-table-rights-fixture";
import { cleanText } from "./clean-text";
import { HEAVY_TEXT, HIDDEN_KINDS, KEPT_TEXT, mixedTexts, TEXT_EXAMPLES } from "./clean-text-examples";
import {
  answerTo, cleanDown, cleanedByDatabase, cleanUp, joinSchoolSql, openCleanWorld, renameSql, savedAs, tableRules, TEXT_FIELDS, textFields, type TextField,
} from "./clean-text-fixture";
import { CLEAN_TEXT_READ_MAX, OCCASION_NOTE_MAX, PROFILE_TEXT_MAX, REPORT_NOTE_MAX } from "./constants";
import { actAs, story } from "./posts-fixture";
import { displayNameFromGoogle, usernameSchema } from "./schemas";
import * as characters from "./text-characters";

const LIMITS: Record<TextField, number> = { caption: OCCASION_NOTE_MAX, city: PROFILE_TEXT_MAX, profession: PROFILE_TEXT_MAX, "report note": REPORT_NOTE_MAX };
const BROKEN_RULE = "23514";

let db: PGlite;
beforeAll(async () => {
  db = await openCleanWorld({ migrated: true });
}, 120_000);
afterAll(async () => {
  await db?.close();
});

describe("the database's cleaner and the app's", () => {
  it("give the same text for every example", async () => {
    const saved = await cleanedByDatabase(db, TEXT_EXAMPLES.map(([, typed]) => typed));
    expect(TEXT_EXAMPLES.map(([name], index) => [name, saved[index]])).toEqual(TEXT_EXAMPLES.map(([name, , expected]) => [name, expected]));
  });

  it("give the same text for thousands of random ones", async () => {
    const texts = mixedTexts(20_000);
    const saved = await cleanedByDatabase(db, texts);
    expect(texts.filter((text, index) => cleanText(text) !== saved[index])).toEqual([]);
  });

  // One text for each character there is, between two English letters and between two Marathi ones, in pieces short enough to be read whole.
  it("treat every character there is alike", async () => {
    const all = Array.from({ length: 0x110000 }, (_, code) => code).filter((code) => code > 0 && (code < 0xd800 || code > 0xdfff));
    const piece = 1_000;
    const texts = Array.from({ length: Math.ceil(all.length / piece) }, (_, at) =>
      all.slice(at * piece, (at + 1) * piece).map((code) => `a${String.fromCodePoint(code)}bक${String.fromCodePoint(code)}ष`).join(""),
    );
    const saved = await cleanedByDatabase(db, texts);
    expect(texts.flatMap((text, index) => (cleanText(text) === saved[index] ? [] : [index * piece]))).toEqual([]);
  }, 60_000);

  it("hold the same lists of characters and read as much of a text", () => {
    const inDatabase = (list: string) =>
      list.replace(/[0-9a-f]+/g, (code) => (code.length > 4 ? `\\U${code.toUpperCase().padStart(8, "0")}` : `\\u${code.toUpperCase().padStart(4, "0")}`)).replaceAll(" ", "");
    const migration = cleanUp().replace(/'\n\s*'/g, "");
    for (const [name, list] of Object.entries(characters)) expect(migration.includes(`'${inDatabase(list)}'`), name).toBe(true);
    expect(migration).toContain(`left(p_text, ${CLEAN_TEXT_READ_MAX})`);
  });

  it.each(HEAVY_TEXT)("the database's is quick too, however long the text: %s", async (_name, text) => {
    const start = performance.now();
    await cleanedByDatabase(db, [text]);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe.each(textFields)("a %s written straight to the database by a signed-in member", (field) => {
  it.each(HIDDEN_KINDS)("is saved without %s", async (_name, hidden) => {
    expect(await savedAs(db, field, `Pu${hidden}ne`)).toBe("Pune");
  });

  it("is empty when nothing can be seen in it", async () => {
    expect(await savedAs(db, field, "\u200B\u2060 \u202E")).toBeNull();
  });

  it("keeps Marathi, Hindi, emoji and ordinary punctuation as they are", async () => {
    for (const [name, typed] of KEPT_TEXT) expect(await savedAs(db, field, typed), name).toBe(typed);
  });

  it("has no piled marks and no run of empty lines", async () => {
    expect(await savedAs(db, field, `x${"\u0302".repeat(50)}\n\n\n\n\ny`)).toBe("x\u0302\u0302\u0302\u0302\n\ny");
  });

  it("is measured after it is cleaned, an emoji counted once, as the app does", async () => {
    const { save } = TEXT_FIELDS[field];
    const most = "\u{1F44D}".repeat(LIMITS[field]);
    expect(await savedAs(db, field, `\u200B${most}\u202E `)).toBe(most);
    expect(await answerTo(db, "member", save(`${most}a`))).toBe(BROKEN_RULE);
    expect(await answerTo(db, "member", save("a".repeat(CLEAN_TEXT_READ_MAX * 2)))).toBe(BROKEN_RULE);
  });
});

describe("a member's name in the database", () => {
  const ALLOWED = ["Ravi K", "O'Neil-Jr. 2", "Lt. Col. S. Pawar", "Al", "a".repeat(40), "9 Tilak", "Asha  Rao"];
  const REFUSED = {
    "a Cyrillic letter that looks English": "R\u0430vi",
    "a Greek capital that looks English": "\u0391sha",
    "wide letters": "\uFF32avi",
    "a hidden character": "Ra\u200Bvi",
    "another kind of space": "Ravi\u00A0K",
    "a space at the end": "Ravi ",
    "a line at the end": "Ravi\n",
    "a space at the start": " Ravi",
    "an accent": "Ravi\u0301",
    "Marathi letters": "रवी",
    "one letter": "R",
    "forty-one letters": "a".repeat(41),
    "a sign the app refuses": "Ravi@K",
  };

  it.each(ALLOWED)("may be %s, on a new profile and a changed one, as in the app", async (name) => {
    expect(usernameSchema.parse(name)).toBe(name);
    expect([await answerTo(db, "member", renameSql(name)), await answerTo(db, "newcomer", joinSchoolSql(name))]).toEqual(["ran", "ran"]);
  });

  it.each(Object.entries(REFUSED))("may not have %s, on a new profile or a changed one", async (_why, name) => {
    const parsed = usernameSchema.safeParse(name);
    expect(parsed.success && parsed.data === name).toBe(false);
    expect([await answerTo(db, "member", renameSql(name)), await answerTo(db, "newcomer", joinSchoolSql(name))]).toEqual([BROKEN_RULE, BROKEN_RULE]);
  });

  it("agrees with the app on every character of the first planes", async () => {
    const codes = Array.from({ length: 0x3000 }, (_, code) => code).slice(1);
    const { rows } = await db.query<{ rule: string }>(
      `select pg_get_expr(conbin, conrelid) as rule from pg_constraint where conname = 'profiles_username_letters'`,
    );
    const { rows: taken } = await db.query<{ code: number }>(
      `select code from (select code, 'a' || chr(code) || 'b' as username from unnest($1::int[]) as code) names where ${rows[0]!.rule} order by code`,
      [codes],
    );
    expect(taken.map(({ code }) => code)).toEqual(codes.filter((code) => usernameSchema.safeParse(`a${String.fromCodePoint(code)}b`).success));
  });

  it("can still come from Google when somebody signs up", async () => {
    const name = displayNameFromGoogle("  Sunil   Pawar ")!;
    expect(await answerTo(db, "newcomer", joinSchoolSql(name))).toBe("ran");
  });
});

describe("what stays as it was", () => {
  it("a member still cannot change another member's text or name", async () => {
    const other = `where id = '${people.ravi}' returning id`;
    await story(db, async () => {
      expect(await actAs(db, "member", `update public.profiles set city = 'Pune' ${other}`)).toEqual([]);
      expect(await actAs(db, "member", `update public.profiles set username = 'Somebody' ${other}`)).toEqual([]);
    });
  });

  it.each(["visitor", "member", "admin"] as const)("a %s cannot call the new functions", async (as) => {
    expect(await answerTo(db, as, `select public.clean_text('a')`)).toBe("42501");
    expect(await answerTo(db, as, `select public.clean_member_text()`)).toBe("42501");
  });

  it("running it twice changes nothing more, and the rollback puts everything back", async () => {
    const [plain, undone] = await Promise.all([openCleanWorld({ migrated: false }), openCleanWorld({ migrated: true })]);
    const whole = [await catalogue(db), await tableRules(db)];
    await undone.exec(cleanUp());
    expect([await catalogue(undone), await tableRules(undone)]).toEqual(whole);
    await undone.exec(cleanDown());
    await undone.exec(cleanDown());
    expect([await catalogue(undone), await tableRules(undone)]).toEqual([await catalogue(plain), await tableRules(plain)]);
    await Promise.all([plain.close(), undone.close()]);
  }, 120_000);
});
