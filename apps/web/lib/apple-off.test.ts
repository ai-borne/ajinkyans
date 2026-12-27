import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { apiErrors } from "@/content/api";
import { APPLE_SUBJECT, appleSeconds, fakeApple } from "./apple-fixtures.ts";
import { appleWasSwitchedOff, finishAppleOff, startAppleOff, type AppleOffWorld } from "./apple-off.ts";
import { withDiagnostics } from "./diagnostics-server.ts";

const MEMBER = "00000000-0000-4000-8000-00000000a001";
const OTHER = "00000000-0000-4000-8000-00000000a002";
const BACK = "https://ajinkyans.com/auth/apple/callback";

let apple: ReturnType<typeof fakeApple>;
let cookies: Map<string, string>;
let session: { userId: string; appleSubject: string | null } | null;
let world: AppleOffWorld;
let clock: number;

beforeEach(() => {
  apple = fakeApple();
  cookies = new Map();
  clock = appleSeconds * 1000;
  session = { userId: MEMBER, appleSubject: APPLE_SUBJECT };
  world = {
    session: async () => session ?? { error: Response.json({}, { status: 401 }) },
    jar: { get: (name) => cookies.get(name), set: (name, value) => void cookies.set(name, value), delete: (name) => void cookies.delete(name) },
    secret: "server-only",
    appleSecret: "apple-web-secret",
    returnTo: BACK,
    now: () => clock,
    fetcher: apple.world.fetcher,
  };
});

/** Goes to Apple and comes back, as Apple would send the member. */
async function trip(change: Record<string, string> = {}) {
  const { address } = (await (await startAppleOff(world)).json()) as { address: string };
  const sent = new URL(address).searchParams;
  apple.world.claims.nonce = sent.get("nonce");
  return new Request(`${BACK}?${new URLSearchParams({ code: "one-time", state: sent.get("state")!, ...change })}`);
}
const end = async (request: Request) => new URL((await finishAppleOff(request, world)).headers.get("location")!).search;
const revoked = () => apple.asked.filter(({ path }) => path === "/auth/revoke").length;
const proven = (userId = MEMBER) => appleWasSwitchedOff(world, userId);

describe("switching Apple's sign-in off before an account is deleted", () => {
  it("sends the member to Apple, switches it off when they are back, and can then prove it, for them alone", async () => {
    assert.equal(await proven(), false);
    assert.equal(await end(await trip()), "?back=appleOff");
    assert.equal(revoked(), 1);
    assert.equal(await proven(), true);
    assert.equal(await proven(OTHER), false);
  });

  it("stops being proof after ten minutes, and never is when it was changed", async () => {
    await end(await trip());
    const proof = cookies.get("aj_apple_off")!;
    cookies.set("aj_apple_off", proof.replace(/^\d+/, (until) => String(Number(until) + 60_000)));
    assert.equal(await proven(), false);
    cookies.set("aj_apple_off", proof);
    clock += 10 * 60_000;
    assert.equal(await proven(), false);
  });

  it("does nothing on a return that this member did not start here: no trip, another's state, or a state used before", async () => {
    const good = await trip();
    const state = new URL(good.url).searchParams.get("state")!;
    cookies.clear();
    assert.equal(await end(good), "?back=appleNotOff");
    assert.equal(await end(await trip({ state: state.replace(/^./, (first) => (first === "0" ? "1" : "0")) })), "?back=appleNotOff");
    session = { userId: OTHER, appleSubject: "001.other" };
    const theirs = await trip();
    session = { userId: MEMBER, appleSubject: APPLE_SUBJECT };
    assert.equal(await end(theirs), "?back=appleNotOff");
    const once = await trip();
    assert.equal(await end(once), "?back=appleOff");
    assert.equal(await end(once), "?back=appleNotOff");
    assert.equal(revoked(), 1);
  });

  it("leaves another person's Apple account on, and proves nothing", async () => {
    const request = await trip();
    apple.world.claims.sub = "009.somebody.else";
    assert.equal(await end(request), "?back=appleOther");
    assert.equal(revoked(), 0);
    assert.equal(await proven(), false);
  });

  it("says it did not happen when Apple refuses or does not answer, and works when the member tries again", async () => {
    apple.world.instead["/auth/revoke"] = () => new Response(null, { status: 503 });
    assert.equal(await end(await trip()), "?back=appleNotOff");
    assert.equal(await proven(), false);
    delete apple.world.instead["/auth/revoke"];
    assert.equal(await end(await trip()), "?back=appleOff");
    assert.equal(await proven(), true);
  });

  it("reports what failed at Apple by its step and code alone, and reports nothing of a member who pressed Cancel", async () => {
    const sent: DiagnosticEvent[] = [];
    const kept: Promise<unknown>[] = [];
    const watched = { relay: { send: async (event: DiagnosticEvent) => void sent.push(event) }, limiter: { limit: async () => ({ success: true }) }, keepGoing: (work: Promise<unknown>) => void kept.push(work), release: "local" };
    const watchedEnd = async (request: Request) => (await withDiagnostics((asked) => finishAppleOff(asked, world), watched)(request)).headers.get("location");
    await watchedEnd(await trip({ error: "user_cancelled_authorize" }));
    apple.world.instead["/auth/token"] = () => Response.json({ error: "invalid_client" }, { status: 400 });
    await watchedEnd(await trip());
    delete apple.world.instead["/auth/token"];
    apple.world.instead["/auth/revoke"] = () => new Response(null, { status: 503 });
    await watchedEnd(await trip());
    await Promise.all(kept);
    assert.deepEqual(sent.map(({ tags }) => tags), [
      { area: "appleOff", side: "server", step: "exchange", status: 400, code: "invalid_client" },
      { area: "appleOff", side: "server", step: "revoke", status: 503 },
    ]);
    assert.doesNotMatch(JSON.stringify(sent), /one-time|made-up-refresh|apple-web-secret|001234/);
  });

  it("asks Apple nothing for somebody who is not signed in, has no Apple sign-in, or when the server has no secret", async () => {
    session = null;
    assert.equal((await startAppleOff(world)).status, 401);
    assert.equal((await finishAppleOff(new Request(`${BACK}?code=c&state=s`), world)).headers.get("location"), "https://ajinkyans.com/login");
    session = { userId: MEMBER, appleSubject: null };
    assert.deepEqual(await (await startAppleOff(world)).json(), { error: apiErrors.appleNotConnected });
    session = { userId: MEMBER, appleSubject: APPLE_SUBJECT };
    world.appleSecret = "";
    assert.equal((await startAppleOff(world)).status, 503);
    assert.deepEqual(apple.asked, []);
    assert.equal(cookies.size, 0);
  });
});
