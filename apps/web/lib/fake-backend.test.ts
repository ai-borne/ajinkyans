import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { PHOTO_PAGE_SIZE, SESSION_ENDED_CODE, fetchBlockedMembers, fetchOpenReports, fetchShareHeader, fetchSharedPosts, fetchViewerContext, likePhoto, photoObjectKeys, readNotificationChoices, saveNotificationChoices, sharedPhotoShown, unlikePhoto, type Database } from "@ajinkyans/core";
import { feedCursorFrom, fetchPhoto, fetchPosts, isWholePost } from "@ajinkyans/core/client";
import { startFakeBackend, type FakeBackend } from "../e2e/fake-backend.ts";
import { ACCOUNTS, ADMIN_EMAIL, NEWCOMER_EMAIL, TOGETHER_EMAIL, UNLUCKY_EMAIL, unansweredEmail } from "../e2e/fake-accounts.ts";
import { FEED_PHOTOS, MEMBER, MEMBER_EMAIL, UNREAD } from "../e2e/fake-data.ts";
import { LOOKUPS_PATH, photoLookups } from "../e2e/fake-lookups.ts";
import { FAMILY_PHOTO_IDS, FAMILY_POSTS, FEED_POSTS, TOGETHER_COVER, TOGETHER_IDS } from "../e2e/fake-posts.ts";
import { FAMILY_HASH } from "../e2e/fake-screens.ts";
import { FAKE_KEYS, secretNames, withoutSecrets } from "./e2e-env.ts";
import { SHOWN_NOTICE_KINDS } from "./notice-kinds.ts";
import { readSessionIdentity, verifySessionIdentity } from "./session-claims.ts";

const root = join(import.meta.dirname, "..");
const names = secretNames(readFileSync(join(root, ".dev.vars.example"), "utf8"));
const clean = withoutSecrets(process.env, names);
// Port 0 asks the computer for any free port, so the tests never meet a browser run that is already going.
const ANY_PORT = "http://127.0.0.1:0";

// The library keeps published signing keys by storage key, so each backend gets its own or one run's would answer for another's.
const clientOf = (backend: FakeBackend, key: string = FAKE_KEYS.anon) =>
  createClient<Database>(backend.address, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: backend.address } });

async function signedIn(backend: FakeBackend, email = MEMBER_EMAIL) {
  const client = clientOf(backend);
  const { data, error } = await client.auth.signInWithPassword({ email, password: "anything" });
  assert.equal(error, null);
  return { client, token: data.session!.access_token };
}

describe("the fake backend cannot be started with anything real", () => {
  for (const address of [
    "https://abcdefgh.supabase.co",
    "http://abcdefgh.supabase.co",
    "http://0.0.0.0:4175",
    "http://192.168.1.10:4175",
    "http://127.0.0.1.example.com:4175",
    "http://127.0.0.1:4175@example.com",
    "https://127.0.0.1:4175",
    "not an address",
  ]) {
    it(`refuses the address ${address}`, async () => {
      await assert.rejects(startFakeBackend({ address, env: clean, names }), /only this computer's own address/);
    });
  }

  it("refuses when any one of the app's secrets is set, naming it but never printing its value", async () => {
    for (const name of names) {
      const value = `real-value-of-${name}`;
      await assert.rejects(startFakeBackend({ address: ANY_PORT, env: { ...clean, [name]: value }, names }), (error: Error) => {
        assert.match(error.message, new RegExp(`\\b${name}\\b`));
        assert.ok(!error.message.includes(value), "the value was printed");
        return true;
      });
    }
  });

  it("refuses when it is not told which names are secret, since then it could not check", async () => {
    await assert.rejects(startFakeBackend({ address: ANY_PORT, env: clean, names: [] }), /secret names/);
  });
});

describe("the fake sign-in", () => {
  let backend: FakeBackend;
  before(async () => {
    backend = await startFakeBackend({ address: ANY_PORT, env: clean, names });
  });
  after(() => backend.close());

  const jwks = async (from: FakeBackend) =>
    (await (await fetch(`${from.address}/auth/v1/.well-known/jwks.json`, { headers: { apikey: FAKE_KEYS.anon } })).json()) as { keys: Record<string, unknown>[] };

  it("signs a session the app's own two checks accept", async () => {
    const { client, token } = await signedIn(backend);
    assert.equal((await readSessionIdentity(client.auth, token))?.userId, MEMBER.id);
    assert.equal((await verifySessionIdentity(client.auth, token))?.userId, MEMBER.id);
  });

  it("signs with a key made fresh for each run, and publishes only its public half", async () => {
    const second = await startFakeBackend({ address: ANY_PORT, env: clean, names });
    try {
      const [mine, other] = [(await jwks(backend)).keys[0]!, (await jwks(second)).keys[0]!];
      assert.notEqual(mine.x, other.x);
      assert.equal(mine.d, undefined);
      const { token } = await signedIn(backend);
      assert.equal(await readSessionIdentity(clientOf(second).auth, token), null, "a session from another run was accepted");
    } finally {
      await second.close();
    }
  });

  it("knows only its made-up member", async () => {
    const { data } = await clientOf(backend).auth.signInWithPassword({ email: "someone@example.org", password: "anything" });
    assert.equal(data.session, null);
  });

  it("finishes a sign-in that came back from the Google stand-in, only for a made-up member and only with the browser's own proof", async () => {
    const finish = async (body: Record<string, string>) =>
      (await fetch(`${backend.address}/auth/v1/token?grant_type=pkce`, { method: "POST", headers: { apikey: FAKE_KEYS.anon }, body: JSON.stringify(body) })).status;
    assert.equal(await finish({ auth_code: MEMBER_EMAIL, code_verifier: "made-up" }), 200);
    assert.equal(await finish({ auth_code: MEMBER_EMAIL }), 400);
    assert.equal(await finish({ auth_code: "someone@example.org", code_verifier: "made-up" }), 400);
  });

  it("ends the session on sign-out, so the check that asks the sign-in service refuses it", async () => {
    const { client, token } = await signedIn(backend);
    await client.auth.signOut();
    assert.equal(await verifySessionIdentity(client.auth, token), null);
  });
});

describe("the fake database, asked by the app's own queries", () => {
  let backend: FakeBackend;
  before(async () => {
    backend = await startFakeBackend({ address: ANY_PORT, env: clean, names });
  });
  after(() => backend.close());

  it("answers what every member page reads first", async () => {
    const { client } = await signedIn(backend);
    assert.deepEqual(await fetchViewerContext(client, SHOWN_NOTICE_KINDS), { profile: MEMBER, vouchingEnabled: true, unread: UNREAD });
  });

  it("pages the Feed newest first, with nothing repeated and nothing missed", async () => {
    const { client } = await signedIn(backend);
    const first = await fetchPosts(client, {});
    assert.equal(first.length, PHOTO_PAGE_SIZE);
    const second = await fetchPosts(client, { cursor: feedCursorFrom(first.at(-1)!) });
    assert.ok(second.length > 0, "there must be a second page for the browser tests to load");
    assert.deepEqual([...first, ...second].map((post) => post.id), FEED_POSTS.map((row) => row.id));
    assert.deepEqual([...first, ...second].map((post) => post.photos[0]!.id), FEED_PHOTOS.map((row) => row.id));
  });

  it("finds one photograph's files for a signed-in member, and tells a test which were looked up, in order", async () => {
    const { client } = await signedIn(backend);
    const before = (await photoLookups(backend.address)).length;
    const [first, second] = [FEED_PHOTOS[1]!, FEED_PHOTOS[2]!];
    for (const { id, uploader_id, updated_at } of [first, second, first]) {
      const { data } = await client.from("photos").select("display_key, thumb_key, master_key, updated_at, uploader_id").eq("id", id).maybeSingle();
      const { display, thumb, master } = photoObjectKeys(id);
      assert.deepEqual([data?.display_key, data?.thumb_key, data?.master_key, data?.updated_at, data?.uploader_id], [display, thumb, master, updated_at, uploader_id]);
    }
    assert.deepEqual((await photoLookups(backend.address)).slice(before), [first.id, second.id, first.id]);
    assert.equal((await fetch(`${backend.address}${LOOKUPS_PATH}`)).status, 401);
  });

  it("narrows to a batch, a member and one photograph, and brings a post's other photographs only when it is asked for by itself", async () => {
    const { client } = await signedIn(backend);
    const batch = await fetchPosts(client, { batchYear: MEMBER.passout_year });
    assert.ok(batch.length > 0 && batch.length < FEED_POSTS.length);
    assert.ok(batch.every((post) => post.batch_year === MEMBER.passout_year));
    const own = await fetchPosts(client, { uploaderId: MEMBER.id });
    assert.ok(own.every((post) => post.uploader_id === MEMBER.id));
    assert.ok(own.some((post) => post.held), "Me must have a held photograph to mark");
    const wanted = FEED_PHOTOS[3]!.id;
    assert.equal((await fetchPhoto(client, wanted))?.id, wanted);
    const listed = own.find((post) => post.photos[0]!.id === TOGETHER_COVER.id)!;
    assert.deepEqual([listed.photo_count, isWholePost(listed)], [TOGETHER_IDS.length, false]);
    const [whole] = await fetchPosts(client, { postId: listed.id });
    assert.deepEqual(whole!.photos.map(({ id }) => id), TOGETHER_IDS);
  });

  it("fails one made-up member's first reading of the photographs after each sign-in, and answers the next", async () => {
    for (let visit = 1; visit <= 2; visit += 1) {
      const { client } = await signedIn(backend, UNLUCKY_EMAIL);
      await assert.rejects(fetchPosts(client, {}));
      assert.equal((await fetchPosts(client, {})).length, PHOTO_PAGE_SIZE);
    }
  });

  it("lists a blocked member for Settings", async () => {
    const { client } = await signedIn(backend);
    const answer = await fetchBlockedMembers(client);
    assert.ok(answer.ok && answer.blocked.length > 0);
  });

  it("gives each made-up account its own profile, and someone new none", async () => {
    // One member is only told who they are together with something else, which has its own test below.
    for (const { email, profile } of ACCOUNTS.filter((account) => account.email !== TOGETHER_EMAIL)) {
      const { client } = await signedIn(backend, email);
      assert.deepEqual((await fetchViewerContext(client, SHOWN_NOTICE_KINDS))?.profile, profile, email);
    }
    assert.equal(ACCOUNTS.find(({ email }) => email === NEWCOMER_EMAIL)?.profile, null);
  });

  it("never answers some members' sign-outs, and ends the sign-ins from before one for the server alone", async () => {
    const [mine, others] = await Promise.all([signedIn(backend, unansweredEmail("one")), signedIn(backend, unansweredEmail("two"))]);
    assert.equal((await mine.client.auth.signOut({ scope: "global" })).error?.status, 503);
    const { sub, session_id } = JSON.parse(Buffer.from(mine.token.split(".")[1]!, "base64url").toString()) as { sub: string; session_id: string };
    const [now, long] = [new Date(Date.now() + 1000).toISOString(), new Date(0).toISOString()];
    const asked = { p_member: sub, p_sign_in: session_id, p_given_at: long, p_left_at: now };
    assert.equal((await others.client.rpc("end_sign_ins", asked)).status, 403);
    assert.equal((await clientOf(backend, FAKE_KEYS.service).rpc("end_sign_ins", asked)).data, true);
    assert.ok((await mine.client.auth.getUser(mine.token)).error);
    assert.equal((await others.client.auth.getUser(others.token)).error, null);
  });

  it("shows reports and held photographs to the admin only", async () => {
    const admin = await signedIn(backend, ADMIN_EMAIL);
    const reports = await fetchOpenReports(admin.client);
    assert.ok(reports.ok && reports.reports.length > 0);
    assert.ok(((await admin.client.rpc("held_photos")).data ?? []).length > 0);
    const member = await signedIn(backend);
    assert.equal((await fetchOpenReports(member.client)).ok, false);
    assert.equal((await member.client.rpc("held_photos")).status, 403);
  });

  it("opens a family link to the server's own client only, and only the one it knows", async () => {
    const server = clientOf(backend, FAKE_KEYS.service);
    assert.equal((await fetchShareHeader(server, FAMILY_HASH)).ok, true);
    const page = await fetchSharedPosts(server, FAMILY_HASH, {});
    assert.ok(page.ok);
    assert.deepEqual(page.posts.map(({ id }) => id), FAMILY_POSTS.map(({ id }) => id));
    assert.doesNotMatch(JSON.stringify(page.posts), /Made Up/);
    const together = page.posts.find((post) => !isWholePost(post))!;
    const whole = await fetchSharedPosts(server, FAMILY_HASH, { postId: together.id });
    assert.deepEqual(whole.ok && whole.posts.map(({ photos }) => photos.map(({ id }) => id)), [TOGETHER_IDS]);
    assert.deepEqual(await fetchShareHeader(server, "b".repeat(64)), { ok: false, reason: "not_found" });
    const [shown, waiting] = [FAMILY_PHOTO_IDS[0]!, FEED_PHOTOS[0]!.id];
    assert.equal(await sharedPhotoShown(server, FAMILY_HASH, shown), true);
    assert.equal(await sharedPhotoShown(server, FAMILY_HASH, waiting), false);
    assert.equal(await sharedPhotoShown(server, "b".repeat(64), shown), false);
    const { client } = await signedIn(backend);
    assert.deepEqual(await fetchShareHeader(client, FAMILY_HASH), { ok: false, reason: "failed" });
  });

  it("takes a member's like and unlike of a photograph they can see, sent as its id and nothing else", async () => {
    const { client } = await signedIn(backend);
    const id = FEED_PHOTOS[2]!.id;
    assert.equal((await likePhoto(client, id)).ok, true);
    assert.equal((await unlikePhoto(client, id)).ok, true);
    assert.equal((await likePhoto(client, MEMBER.id)).ok, false);
    const forSomeoneElse = { photo_id: id, profile_id: FEED_PHOTOS[1]!.uploader_id };
    assert.equal((await client.from("photo_likes").upsert(forSomeoneElse as never, { onConflict: "photo_id,profile_id" })).status, 403);
    assert.equal((await likePhoto(clientOf(backend), id)).ok, false);
  });

  it("reads and takes a member's choice about tag emails, and refuses one that is no choice", async () => {
    const { client } = await signedIn(backend);
    assert.deepEqual(await readNotificationChoices(client), { ok: true, choices: { tagEmail: true } });
    assert.deepEqual(await saveNotificationChoices(client, { tagEmail: false }), { ok: true, choices: { tagEmail: false } });
    assert.equal((await client.rpc("choose_notifications", { p_tag_email: "off" as never })).status, 400);
    assert.equal((await readNotificationChoices(clientOf(backend))).ok, false);
  });

  it("refuses a session that has ended, with time left on its pass, in the real database's own words", async () => {
    const { client, token } = await signedIn(backend);
    const { client: other, token: still } = await signedIn(backend);
    assert.notEqual(token, still);
    const held = createClient<Database>(backend.address, FAKE_KEYS.anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    assert.equal((await held.rpc("notices_page")).error, null);
    await client.auth.signOut({ scope: "local" });
    assert.equal((await held.rpc("notices_page")).error?.code, SESSION_ENDED_CODE);
    assert.equal(await fetchViewerContext(held, SHOWN_NOTICE_KINDS), null);
    assert.notEqual(await fetchViewerContext(other, SHOWN_NOTICE_KINDS), null);
  });

  it("tells nothing to a visitor who is not signed in, or who brings any other key", async () => {
    await assert.rejects(fetchPosts(clientOf(backend), {}));
    await assert.rejects(fetchPosts(clientOf(backend, "another-key"), {}));
  });

  it("answers one member's two questions only when they are asked at the same time", async () => {
    const { client } = await signedIn(backend, TOGETHER_EMAIL);
    const [viewer, photos] = await Promise.all([fetchViewerContext(client, SHOWN_NOTICE_KINDS), fetchPosts(client, {})]);
    assert.equal(viewer?.profile?.username, "Made Up Together");
    assert.equal(photos.length, PHOTO_PAGE_SIZE);
    await assert.rejects(fetchPosts(client, {}));
    assert.ok((await fetchPosts(client, { cursor: feedCursorFrom(photos.at(-1)!) })).length > 0, "a later page is asked for on its own");
  });

  it("fails loudly on a call or a filter it does not know, so a screen is never tested against a wrong answer", async () => {
    const { client } = await signedIn(backend);
    const unknown = await client.rpc("own_photo_ids");
    assert.equal(unknown.status, 501);
    await assert.rejects(fetchPosts(client, { occasion: "sports" }));
    assert.deepEqual(await fetchPosts(client, { house: "tilak" }), []);
  });
});
