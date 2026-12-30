import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LEAVING_MINUTES } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import {
  FREE_PLAN_SUBREQUESTS,
  OTHER_SUBREQUESTS,
  PHOTOS_PER_ROUND,
  deleteAccount,
  type AccountDeletionWorld,
} from "./account-delete.ts";
import { PROGRESS_LIFETIME_MS } from "./account-delete-progress.ts";
import { ask, confirmed, memberId, photoIds, schoolNumber, setup } from "./account-delete-fixtures.ts";
import { R2_ATTEMPTS, R2_DELETE_BATCH, photoFileKeys } from "./r2.ts";

// Integration: account deletion in rounds, so it fits a Workers Free plan request (about 50 subrequests). Each round
// deletes the files of a few photographs and hands back a signed progress token; only the round that finds no file left
// deletes the member. The real steps, the real token and the real storage code; the services are made up.

type Answer = { status: number; body: { ok?: true; error?: string; progress?: string; remaining?: number } };

async function answer(response: Response): Promise<Answer> {
  return { status: response.status, body: (await response.json()) as Answer["body"] };
}

// Follows the server's tokens, as the browser does, until it stops. Gives every answer.
async function follow(world: AccountDeletionWorld, first: unknown = confirmed, rounds = 100) {
  const answers: Answer[] = [];
  let body = first;
  for (let round = 0; round < rounds; round += 1) {
    const next = await answer(await deleteAccount(ask(body), world));
    answers.push(next);
    if (next.status !== 202) break;
    body = { schoolNumber, progress: next.body.progress };
  }
  return answers;
}

const keysPerPhoto = photoFileKeys(photoIds(1)[0]!).length;

describe("deleting an account in rounds", () => {
  it("fits one Workers Free plan request: each round's storage calls, retries included, and the rest stay under 50", () => {
    assert.ok(PHOTOS_PER_ROUND >= 1);
    const storageCalls = Math.ceil((PHOTOS_PER_ROUND * keysPerPhoto) / R2_DELETE_BATCH) * R2_ATTEMPTS;
    assert.ok(storageCalls + OTHER_SUBREQUESTS <= FREE_PLAN_SUBREQUESTS);
  });

  it("fills one bucket delete and never needs a second, so 100 photographs go in one round", () => {
    assert.ok(PHOTOS_PER_ROUND * keysPerPhoto <= R2_DELETE_BATCH);
    assert.ok((PHOTOS_PER_ROUND + 1) * keysPerPhoto > R2_DELETE_BATCH);
    assert.ok(PHOTOS_PER_ROUND >= 100);
  });

  it("deletes a few photographs' files a round, then the member only once every file is gone, then the session", async () => {
    const ids = photoIds(PHOTOS_PER_ROUND * 2 + 1);
    const { world, log, removed } = setup({ ids });
    const answers = await follow(world);
    assert.deepEqual(answers.map((each) => each.status), [202, 202, 200]);
    assert.deepEqual(answers.map((each) => each.body.remaining), [PHOTOS_PER_ROUND + 1, 1, undefined]);
    assert.deepEqual(removed.sort(), ids.flatMap(photoFileKeys).sort());
    const files = log.filter((line) => line.startsWith("files"));
    assert.deepEqual(files, [`files ${PHOTOS_PER_ROUND * keysPerPhoto}`, `files ${PHOTOS_PER_ROUND * keysPerPhoto}`, `files ${keysPerPhoto}`]);
    assert.equal(log.indexOf(`delete user ${memberId}`), log.length - 2);
    assert.equal(log.at(-1), "end session");
  });

  it("asks Turnstile once, in the first round; later rounds carry the server's token instead", async () => {
    const { world, log } = setup({ ids: photoIds(PHOTOS_PER_ROUND * 3) });
    await follow(world);
    assert.deepEqual(log.filter((line) => line.startsWith("human")), ["human human-token"]);
  });

  it("closes the account to new photographs again in every round, so it stays closed for as long as the deletion goes on", async () => {
    const { world, log } = setup({ ids: photoIds(PHOTOS_PER_ROUND * 2 + 1) });
    const answers = await follow(world);
    assert.equal(log.filter((line) => line === "leaving").length, answers.length);
    assert.ok(LEAVING_MINUTES * 60_000 > PROGRESS_LIFETIME_MS);
  });

  it("checks the typed number again in every round", async () => {
    const { world, log } = setup({ ids: photoIds(PHOTOS_PER_ROUND + 1) });
    const [first] = await follow(world, confirmed, 1);
    const wrong = await answer(await deleteAccount(ask({ schoolNumber: "9999", progress: first?.body.progress }), world));
    assert.deepEqual(wrong, { status: 400, body: { error: apiErrors.wrongSchoolNumber } });
    assert.ok(!log.some((line) => line.startsWith("delete user")));
  });

  it("refuses a later round whose token is changed, stale or missing, and deletes nothing more (another member's: see account-delete-progress.test.ts)", async () => {
    const { world, log, clock } = setup({ ids: photoIds(PHOTOS_PER_ROUND * 2) });
    const [first] = await follow(world, confirmed, 1);
    const token = String(first?.body.progress);
    const filesSoFar = log.filter((line) => line.startsWith("files")).length;
    for (const progress of [`${token}x`, token.replace(/^.{8}/, "ffffffff"), ""]) {
      const refused = await answer(await deleteAccount(ask({ schoolNumber, progress }), world));
      assert.deepEqual(refused, { status: 403, body: { error: apiErrors.accountCheckFailed } }, String(progress));
    }
    assert.equal((await deleteAccount(ask({ schoolNumber, progress: 42 }), world)).status, 400);
    clock.now += PROGRESS_LIFETIME_MS + 1;
    assert.equal((await deleteAccount(ask({ schoolNumber, progress: token }), world)).status, 403);
    clock.now -= PROGRESS_LIFETIME_MS + 1;
    assert.equal(log.filter((line) => line.startsWith("files")).length, filesSoFar);
    assert.ok(!log.some((line) => line.startsWith("delete user")));
  });

  it("starts over when a photograph appears behind where the last round stopped, so its files go too", async () => {
    const ids = photoIds(PHOTOS_PER_ROUND * 2, "c");
    const { world, log, removed, ids: live } = setup({ ids });
    const [first] = await follow(world, confirmed, 1);
    const early = photoIds(1, "a")[0]!;
    live.push(early);
    const rest = await follow(world, { schoolNumber, progress: first?.body.progress });
    assert.equal(rest.at(-1)?.status, 200);
    assert.ok(photoFileKeys(early).every((key) => removed.includes(key)));
    assert.ok(log.indexOf(`delete user ${memberId}`) > log.lastIndexOf(log.filter((line) => line.startsWith("files")).at(-1)!));
  });

  it("stops and keeps the account when storage fails in a later round, and says some photographs went", async () => {
    const { world, log } = setup({ ids: photoIds(PHOTOS_PER_ROUND * 3), storageFailsAfter: 1 });
    const answers = await follow(world);
    assert.deepEqual(answers.at(-1), { status: 502, body: { error: apiErrors.storageKept } });
    assert.ok(!log.some((line) => line.startsWith("delete user") || line === "end session"));
  });

  it("never says nothing was removed once an earlier round has deleted files", async () => {
    const { world, log } = setup({ ids: photoIds(PHOTOS_PER_ROUND * 2), previewFailsAfter: 1 });
    const answers = await follow(world);
    assert.deepEqual(answers.at(-1), { status: 503, body: { error: apiErrors.deletionStopped } });
    assert.ok(!log.some((line) => line.startsWith("delete user")));
  });

  it("a later round still refuses the last admin, before deleting more files", async () => {
    const ids = photoIds(PHOTOS_PER_ROUND * 2);
    const { world, log } = setup({ ids, preview: [{ photographs: ids.length, likes: 0, links: 0, last_admin: false }] });
    const [first] = await follow(world, confirmed, 1);
    const admin = setup({ ids, preview: [{ photographs: ids.length, likes: 0, links: 0, last_admin: true }] });
    const refused = await answer(await deleteAccount(ask({ schoolNumber, progress: first?.body.progress }), admin.world));
    assert.equal(refused.status, 409);
    assert.ok(!admin.log.some((line) => line.startsWith("files")));
    assert.equal(log.filter((line) => line.startsWith("files")).length, 1);
  });
});
