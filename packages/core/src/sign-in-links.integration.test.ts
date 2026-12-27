import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogue } from "./account-deletion-fixture";
import { SIGN_IN_LINK_MINUTES, SIGN_IN_PROVIDERS } from "./constants";
import { actAs, callers, codeOf, story, type Caller } from "./posts-fixture";
import { askSql, joinSignIn, linksDown, linksUp, openSignInLinksWorld, requestsOf, signInsOf } from "./sign-in-links-fixture";
import { tableRightsSql } from "./table-rights";
import { refusalAfter as refusal } from "./upload-claims-fixture";

// One alumnus, one account, with one or more ways to sign in to it. A way to sign in is a key to the account, so the member adds it
// from inside, and nothing outside can add it for them, whatever email it carries.
let before: PGlite;
let after: PGlite;
let undone: PGlite;

const members: Caller[] = ["pending", "member", "uploader", "admin", "formerCaptain"];
const NOT_ASKED = "42501";
const newcomer = "00000000-0000-4000-8000-000000001801";

beforeAll(async () => {
  [before, after, undone] = await Promise.all([1, 2, 3].map(() => openSignInLinksWorld({ migrated: false })));
  for (const db of [after, undone]) {
    await db.exec(linksUp());
    await db.exec(linksUp());
  }
  await undone.exec(linksDown());
  await undone.exec(linksDown());
}, 120_000);
afterAll(async () => {
  await Promise.all([before, after, undone].map((db) => db?.close()));
});

describe("the numbers and names", () => {
  it("are the app's own in the migration", () => {
    expect(linksUp()).toContain(`interval '${SIGN_IN_LINK_MINUTES} minutes'`);
    expect(linksUp()).toContain(`provider in (${SIGN_IN_PROVIDERS.map((name) => `'${name}'`).join(", ")})`);
  });
});

describe("a second sign-in for an account that exists", () => {
  it.each(members)("is refused for a %s who did not ask, and nothing of it stays", async (as) => {
    await story(after, async () => {
      expect(await codeOf(joinSignIn(after, callers[as], "apple"))).toBe(NOT_ASKED);
    });
    expect(await signInsOf(after, callers[as])).toEqual(["google"]);
  });

  it.each(members)("is added for a %s who asked for it a moment ago", async (as) => {
    await story(after, async () => {
      await actAs(after, as, askSql("apple"));
      await joinSignIn(after, callers[as], "apple");
      expect(await signInsOf(after, callers[as])).toEqual(["apple", "google"]);
    });
  });

  it("uses the request up, so it opens the account once", async () => {
    await story(after, async () => {
      await actAs(after, "member", askSql("apple"));
      await joinSignIn(after, callers.member, "apple");
      expect(await requestsOf(after, "member")).toEqual([]);
      expect(await codeOf(joinSignIn(after, callers.member, "apple", "apple-another"))).toBe(NOT_ASKED);
    });
  });

  it("is refused once the request is too old", async () => {
    await story(after, async () => {
      await actAs(after, "member", askSql("apple"));
      await after.exec(`update public.sign_in_links set asked_at = now() - interval '${SIGN_IN_LINK_MINUTES} minutes'`);
      expect(await codeOf(joinSignIn(after, callers.member, "apple"))).toBe(NOT_ASKED);
    });
  });

  it("is refused when the member asked for the other provider, or another member asked", async () => {
    await story(after, async () => {
      await actAs(after, "member", askSql("google"));
      expect(await codeOf(joinSignIn(after, callers.member, "apple"))).toBe(NOT_ASKED);
    });
    await story(after, async () => {
      await actAs(after, "uploader", askSql("apple"));
      expect(await codeOf(joinSignIn(after, callers.member, "apple"))).toBe(NOT_ASKED);
    });
  });

  it("is refused for a member whose earlier sign-in is gone: the profile alone makes it their account", async () => {
    await story(after, async () => {
      await after.query(`delete from auth.identities where user_id = $1`, [callers.member]);
      expect(await codeOf(joinSignIn(after, callers.member, "apple"))).toBe(NOT_ASKED);
    });
  });

  it("is refused for someone who signed in but has not filled in the profile form yet", async () => {
    await story(after, async () => {
      await after.query(`insert into auth.users (id, email) values ($1, 'new@example.org')`, [newcomer]);
      await joinSignIn(after, newcomer, "google");
      expect(await codeOf(joinSignIn(after, newcomer, "apple"))).toBe(NOT_ASKED);
    });
  });
});

describe("a first sign-in", () => {
  it.each(SIGN_IN_PROVIDERS)("with %s still makes a new account without asking anyone", async (provider) => {
    await story(after, async () => {
      await after.query(`insert into auth.users (id, email) values ($1, 'new@example.org')`, [newcomer]);
      await joinSignIn(after, newcomer, provider);
      expect(await signInsOf(after, newcomer)).toEqual([provider]);
    });
  });

  it("does not touch the sign-in members have: each later sign-in is saved as before", async () => {
    await story(after, async () => {
      await after.exec("set local role supabase_auth_admin");
      const { affectedRows } = await after.query(`update auth.identities set identity_data = '{"email":"changed@example.org"}' where user_id = $1`, [callers.member]);
      expect(affectedRows).toBe(1);
    });
  });
});

describe("asking", () => {
  it("keeps one request for a member, the latest", async () => {
    await story(after, async () => {
      await actAs(after, "member", askSql("google"));
      await actAs(after, "member", askSql("apple"));
      expect(await requestsOf(after, "member")).toEqual([{ provider: "apple" }]);
    });
  });

  it("is refused to a visitor, the server and someone with no profile, and wants a provider we use", async () => {
    for (const as of ["visitor", "server"] as const) expect(await refusal(after, as, askSql("apple"))).toBe("42501");
    await story(after, async () => {
      await after.query(`insert into auth.users (id) values ($1)`, [newcomer]);
      await after.exec(`set local role authenticated; set local request.jwt.claim.sub = '${newcomer}'`);
      expect(await codeOf(after.exec(askSql("apple")))).toBe("42501");
    });
    for (const provider of ["github", "email", ""]) expect(await refusal(after, "member", askSql(provider))).toBe("22023");
    expect(await refusal(after, "member", `select public.ask_sign_in_link(null)`)).toBe("22023");
  });

  it("is the only way in: nobody can read or write the requests, or call the guard", async () => {
    const rights = await after.query<{ rights: string }>(tableRightsSql("public.sign_in_links"));
    for (const as of ["visitor", "member", "admin", "server"] as const) {
      expect(await refusal(after, as, `select * from public.sign_in_links`)).toBe("42501");
      expect(await refusal(after, as, `insert into public.sign_in_links (member_id, provider) values ('${callers.member}', 'apple')`)).toBe("42501");
      expect(await refusal(after, as, `select public.guard_sign_in_link()`)).toBe("42501");
    }
    expect(rights.rows[0]!.rights).not.toMatch(/anon|authenticated|service_role/);
  });
});

describe("the account and the undo", () => {
  it("takes the request with the account", async () => {
    await story(after, async () => {
      await actAs(after, "member", askSql("apple"));
      await after.query(`delete from auth.users where id = $1`, [callers.member]);
      expect(await requestsOf(after, "member")).toEqual([]);
    });
  });

  it("changes nothing that was there, and the rollback leaves nothing behind", async () => {
    expect(await catalogue(undone)).toEqual(await catalogue(before));
    await story(undone, async () => {
      await joinSignIn(undone, callers.member, "apple");
      expect(await signInsOf(undone, callers.member)).toEqual(["apple", "google"]);
    });
  });
});
