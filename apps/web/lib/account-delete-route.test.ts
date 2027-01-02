import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DB_ERROR_CODES } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { copy } from "@/content/copy";
import { deleteAccount } from "./account-delete.ts";
import { OWN_PHOTO_PAGE } from "./account-member.ts";
import { ask, confirmed, memberId, photoIds, schoolNumber, setup } from "./account-delete-fixtures.ts";
import { photoFileKeys } from "./r2.ts";

// Integration: the real deletion steps, the real reads of the member's own rows and the real storage code, with only
// the session, the bucket, Turnstile and the sign-in service made up.

async function answer(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe("deleting an account: who may", () => {
  it("answers 401 to someone who is not signed in, and checks, reads and deletes nothing", async () => {
    const { world, log, reads } = setup({ signedIn: false });
    const { status } = await answer(await deleteAccount(ask(confirmed), world));
    assert.equal(status, 401);
    assert.deepEqual(log, []);
    assert.deepEqual(reads, []);
  });

  it("answers 403 when Turnstile does not pass, before reading or deleting anything", async () => {
    const { world, log, reads } = setup({ human: false });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 403, body: { error: apiErrors.accountCheckFailed } });
    assert.deepEqual(log, ["human human-token"]);
    assert.deepEqual(reads, []);
  });

  it("answers 400 to a school number that is not the member's own, and deletes nothing", async () => {
    const { world, log } = setup();
    assert.deepEqual(await answer(await deleteAccount(ask({ ...confirmed, schoolNumber: "1205" }), world)), { status: 400, body: { error: apiErrors.wrongSchoolNumber } });
    assert.deepEqual(log, ["human human-token"]);
  });

  it("answers 400 to a request that is not what the page sends, before it asks anybody anything", async () => {
    for (const body of [{ turnstileToken: "human-token" }, { ...confirmed, schoolNumber: 1204 }, { ...confirmed, withoutApple: "true" }, { ...confirmed, userId: "someone-else" }, "not json"]) {
      const { world, log } = setup();
      assert.deepEqual(await answer(await deleteAccount(ask(body), world)), { status: 400, body: { error: apiErrors.accountCheckFailed } }, JSON.stringify(body));
      assert.deepEqual(log, []);
    }
  });

  it("answers 400 to a member with no profile, since there is no number to match", async () => {
    const { world, log } = setup({ profileNumber: null });
    assert.equal((await deleteAccount(ask(confirmed), world)).status, 400);
    assert.ok(!log.some((line) => line.startsWith("delete user")));
  });

  it("says nothing was removed, not that the number is wrong, when the profile cannot be read", async () => {
    const { world, log } = setup({ profileFails: true });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 503, body: { error: apiErrors.accountUnchanged } });
    assert.ok(!log.some((line) => line.startsWith("files") || line.startsWith("delete user")));
  });

  it("accepts the member's own number with spaces around it, read from their own profile row", async () => {
    const { world, reads } = setup();
    const response = await deleteAccount(ask({ ...confirmed, schoolNumber: ` ${schoolNumber} ` }), world);
    assert.equal(response.status, 200);
    assert.ok(reads.includes(`profiles where id=${memberId}`));
  });

  it("answers 503 when the server's service role is not set, before anything is deleted", async () => {
    const { world, log } = setup({ serviceRole: false });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 503, body: { error: apiErrors.serviceRole } });
    assert.deepEqual(log, []);
  });
});

describe("deleting an account: the last admin", () => {
  it("refuses with the sheet's own sentence when the preview says this is the last admin, and deletes no file", async () => {
    const { world, log } = setup({ preview: [{ photographs: 2, likes: 0, links: 0, last_admin: true }] });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), {
      status: 409,
      body: { error: copy.settings.deleteAccount.lastAdmin },
    });
    assert.ok(!log.some((line) => line.startsWith("files") || line.startsWith("delete user")));
  });

  it("maps the database's own last-admin refusal to the same sentence, and keeps the session", async () => {
    const { world, log } = setup({ userError: { code: DB_ERROR_CODES.lastAdmin, message: "last admin" } });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), {
      status: 409,
      body: { error: copy.settings.deleteAccount.lastAdmin },
    });
    assert.ok(!log.includes("end session"));
  });

  it("deletes nothing when the preview cannot be read or is not the expected shape", async () => {
    for (const scenario of [{ previewFails: true }, { preview: [{ photographs: 1 }] }]) {
      const { world, log } = setup(scenario);
      assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 503, body: { error: apiErrors.accountUnchanged } });
      assert.ok(!log.some((line) => line.startsWith("files") || line.startsWith("delete user")));
    }
  });
});

describe("deleting an account: Apple's sign-in first", () => {
  const touched = (log: string[]) => log.some((line) => line.startsWith("files") || line.startsWith("delete user"));

  it("deletes nothing while a member's Apple sign-in is still on, and says what to do", async () => {
    const { world, log } = setup({ apple: "on" });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 409, body: { error: apiErrors.appleFirst, needs: "apple" } });
    assert.ok(!touched(log));
  });

  it("deletes once it is switched off, and for a member who can no longer use that Apple account", async () => {
    for (const [scenario, body] of [[{ apple: "off" }, confirmed], [{ apple: "on" }, { ...confirmed, withoutApple: true }]] as const) {
      const { world, log } = setup(scenario);
      assert.equal((await deleteAccount(ask(body), world)).status, 200);
      assert.ok(touched(log));
    }
  });

  it("offers no way around the other checks with it", async () => {
    const stranger = setup({ apple: "on", human: false });
    assert.equal((await deleteAccount(ask({ ...confirmed, withoutApple: true }), stranger.world)).status, 403);
  });
});

describe("deleting an account: files, then the member, then the session", () => {
  it("deletes every file of every one of the member's photographs, then the member, then ends the session", async () => {
    const ids = photoIds(3);
    const { world, log, removed } = setup({ ids });
    const response = await deleteAccount(ask(confirmed), world);
    assert.deepEqual(await answer(response), { status: 200, body: { ok: true } });
    assert.deepEqual(removed.sort(), ids.flatMap(photoFileKeys).sort());
    assert.deepEqual(log, ["human human-token", "leaving", `files ${ids.length * photoFileKeys(ids[0]!).length}`, `delete user ${memberId}`, "end session"]);
  });

  // Not the cache: Chrome holds the answer back until its cache is empty, more than a minute on a phone.
  it("tells the browser to forget the member's cookies, and never to keep the answer", async () => {
    const { world } = setup();
    const response = await deleteAccount(ask(confirmed), world);
    assert.equal(response.headers.get("clear-site-data"), '"cookies"');
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  });

  it("closes the account to new photographs once every check has passed, and before it lists the ones there are", async () => {
    const { world, log, reads } = setup();
    await deleteAccount(ask(confirmed), world);
    assert.equal(reads.filter((line) => line === "rpc start_leaving").length, 1);
    assert.ok(reads.indexOf("rpc account_deletion_preview") < reads.indexOf("rpc start_leaving"));
    assert.ok(reads.indexOf("rpc start_leaving") < reads.findIndex((line) => line.startsWith("rpc own_photo_ids")));
    assert.ok(log.indexOf("leaving") < log.findIndex((line) => line.startsWith("files")));
  });

  it("deletes nothing when the account cannot be closed to new photographs, and closes none that is not being deleted", async () => {
    const down = setup({ markFails: true });
    const response = await deleteAccount(ask(confirmed), down.world);
    assert.deepEqual([response.status, await response.json(), down.removed], [503, { error: apiErrors.accountUnchanged }, []]);
    for (const scenario of [{ human: false }, { profileNumber: "9999" }, { apple: "on" as const }, { previewFails: true }]) {
      const { world, log } = setup(scenario);
      await deleteAccount(ask(confirmed), world);
      assert.ok(!log.includes("leaving"), JSON.stringify(scenario));
    }
  });

  it("lists the member's photographs with own_photo_ids(), every page, never by reading photos as the member", async () => {
    const ids = photoIds(OWN_PHOTO_PAGE + 2);
    const { world, reads } = setup({ ids });
    assert.equal((await deleteAccount(ask(confirmed), world)).status, 202);
    assert.ok(reads.includes("rpc own_photo_ids order id"));
    assert.ok(reads.includes(`rpc own_photo_ids rows 0-${OWN_PHOTO_PAGE - 1}`));
    assert.ok(reads.includes(`rpc own_photo_ids rows ${OWN_PHOTO_PAGE}-${OWN_PHOTO_PAGE * 2 - 1}`));
    assert.ok(!reads.some((read) => read.startsWith("photos")));
  });

  it("builds every key from the database's photograph ids and the session's member: a request that names others is refused", async () => {
    const ids = photoIds(1);
    const { world, log, removed } = setup({ ids });
    for (const named of [{ keys: ["photos/someone-else/master.webp"] }, { photoIds: photoIds(1, "c") }, { userId: "someone-else" }]) assert.equal((await deleteAccount(ask({ ...confirmed, ...named }), world)).status, 400);
    assert.deepEqual(removed, []);
    assert.equal((await deleteAccount(ask(confirmed), world)).status, 200);
    assert.deepEqual(removed.sort(), photoFileKeys(ids[0]!).sort());
    assert.ok(log.includes(`delete user ${memberId}`));
  });

  it("deletes the member even when they posted nothing, without asking storage", async () => {
    const { world, log } = setup({ ids: [] });
    assert.equal((await deleteAccount(ask(confirmed), world)).status, 200);
    assert.deepEqual(log, ["human human-token", "leaving", `delete user ${memberId}`, "end session"]);
  });

  it("stops before the member is deleted when storage fails, keeps the session, and says so", async () => {
    const { world, log } = setup({ storageFails: true });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 502, body: { error: apiErrors.storageKept } });
    assert.deepEqual(log, ["human human-token", "leaving"]);
  });

  it("deletes nothing when the member's photographs cannot be listed, or a listed id is not an id", async () => {
    for (const scenario of [{ listFails: true }, { ids: ["photos/../x"] }]) {
      const { world, log, removed } = setup(scenario);
      assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 503, body: { error: apiErrors.accountUnchanged } });
      assert.deepEqual(removed, []);
      assert.ok(!log.some((line) => line.startsWith("delete user")));
    }
  });

  it("says the files went but the account did not when the sign-in service fails, and keeps the session", async () => {
    const { world, log } = setup({ userError: { message: "Database error deleting user" } });
    assert.deepEqual(await answer(await deleteAccount(ask(confirmed), world)), { status: 502, body: { error: apiErrors.accountNotDeleted } });
    assert.ok(!log.includes("end session"));
  });

  it("never passes on the sign-in service's own words", async () => {
    const { world } = setup({ userError: { message: "internal detail 42" } });
    assert.doesNotMatch(JSON.stringify(await (await deleteAccount(ask(confirmed), world)).json()), /internal detail/);
  });
});
