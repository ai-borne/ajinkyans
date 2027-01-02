// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNFINISHED_SIGN_OUTS, UNFINISHED_SIGN_OUT_DAYS } from "@ajinkyans/core";
import { FINISH_SIGN_OUT_PATH, SIGN_OUT_PATH, SIGN_OUT_WAITS, UNFINISHED_COOKIE } from "@ajinkyans/core/sign-out";
import { reportServerError } from "@/lib/diagnostics-server";
import { SHARE_COOKIE } from "@/lib/family-cookie";
import { seal } from "@/lib/sealed-text";
import { keptSignOut } from "@/lib/unfinished-sign-out";
import { MEMBER_HERE, SOMEBODY_ELSE, jarOf, signOutWorld, type Cookie, type Trouble } from "@/screen-test/sign-out-world";
import { POST as signOut } from "../../../../auth/sign-out/route";
import { POST } from "./route";

// Signing out while the sign-in service is out of reach, and finishing it later. Only the service and the browser's jar are made up.
const { jar, env } = vi.hoisted(() => ({
  jar: new Map<string, unknown>(),
  env: { SUPABASE_URL: "https://project.supabase.test", SUPABASE_ANON_KEY: "made-up-anon-key", SUPABASE_SERVICE_ROLE_KEY: "made-up-service-key", SITE_URL: "https://ajinkyans.com" },
}));
const cookies = jar as Map<string, Cookie>;
vi.mock("next/headers", () => ({ cookies: async () => jarOf(cookies) }));
vi.mock("@/lib/env", () => ({ workerEnv: () => env, configured: () => true }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));

let world: ReturnType<typeof signOutWorld>;
let here: ReturnType<typeof world.signedIn>;
const at = (path: string, token?: string) => new Request(`https://ajinkyans.com${path}`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {} });
const leave = () => signOut(at(SIGN_OUT_PATH));
const finish = async (token?: string) => {
  const response = await POST(at(FINISH_SIGN_OUT_PATH, token));
  expect(response.status).toBe(200);
  return response.json();
};
const [FINISHED, UNFINISHED, LOST, NONE] = [{ finished: true, outcome: "finished" }, { finished: false, outcome: "unfinished" }, { finished: false, outcome: "lost" }, { finished: true, outcome: "none" }];
const later = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);
const kept = () => [...cookies.keys()].filter((name) => name.startsWith(UNFINISHED_COOKIE));
const reported = () => vi.mocked(reportServerError).mock.calls.map(([report]) => report);
const signIns = (who = MEMBER_HERE) => world.service.signInsOf(who.id);
/** The member signs out here while the service answers so. */
async function leaveWhile(trouble: Trouble) {
  world.trouble.logout = trouble;
  await leave();
  world.trouble.logout = null;
  later(1000);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.mocked(reportServerError).mockClear();
  cookies.clear();
  world = signOutWorld(cookies);
  here = world.signedIn(MEMBER_HERE);
  world.hold(here);
  cookies.set(SHARE_COOKIE, { value: "a-family-link" }).set("aj_layout", { value: "grid" });
  later(1000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("signing out", () => {
  it("ends the session everywhere and takes the family link with it, but not how photographs are laid out", async () => {
    expect((await leave()).status).toBe(303);
    expect(world.loggedOut()).toEqual([{ path: "/auth/v1/logout?scope=global", token: here.access_token }]);
    expect(signIns()).toEqual([]);
    expect([...cookies.keys()]).toEqual(["aj_layout"]);
    expect(reported()).toEqual([]);
  });

  it.each([["down", 503], ["broken", 500], ["refused", 403], ["page", 200], ["empty", 200], ["unreachable", undefined]] as const)(
    "is done only when the service says so with 204: for %s this device forgets everything all the same, and it is still to be finished",
    async (trouble, status) => {
      world.trouble.logout = trouble;
      expect((await leave()).status).toBe(303);
      expect([...cookies.keys()].sort()).toEqual(["aj_layout", UNFINISHED_COOKIE].sort());
      expect(reported()).toEqual([{ area: "signOut", step: "request", ...(status && { status }) }]);
    },
  );

  it("does not hold the member up when the service never answers", async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    world.trouble.logout = "silent";
    const leaving = leave();
    await vi.advanceTimersByTimeAsync(SIGN_OUT_WAITS.service);
    expect((await leaving).status).toBe(303);
    expect(kept()).toHaveLength(1);
    expect([...cookies.keys()].some((name) => name.startsWith("sb-"))).toBe(false);
  });

  describe("for a member who last used the app hours ago", () => {
    beforeEach(() => {
      vi.useRealTimers();
      vi.useFakeTimers();
      world.hold({ ...here, expires_at: Math.floor(Date.now() / 1000) - 60 * 60 });
    });

    it("renews the sign-in on the way, and ends it everywhere", async () => {
      expect((await leave()).status).toBe(303);
      expect([signIns(), kept(), reported()]).toEqual([[], [], []]);
    });

    it.each(["unreachable", "silent", "broken", "down", "page"] as const)("forgets everything here in time when the service is away for the renewal too (%s), and finishes the rest later", async (trouble) => {
      Object.assign(world.trouble, { renewal: trouble, logout: trouble });
      const leaving = leave();
      await vi.advanceTimersByTimeAsync(SIGN_OUT_WAITS.service);
      expect((await leaving).status).toBe(303);
      expect([...cookies.keys()].sort()).toEqual(["aj_layout", UNFINISHED_COOKIE].sort());
      Object.assign(world.trouble, { renewal: null, logout: null });
      // What was still being waited for does not sign the phone in again.
      await vi.advanceTimersByTimeAsync(60_000);
      expect([...cookies.keys()].some((name) => name.startsWith("sb-"))).toBe(false);
      expect(await finish()).toEqual(FINISHED);
      expect([signIns(), kept()]).toEqual([[], []]);
    });
  });

  it("keeps it so that no script and no person can read or use it: sealed, for the server alone", async () => {
    await leaveWhile("down");
    const { value, options } = cookies.get(UNFINISHED_COOKIE)!;
    expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: UNFINISHED_SIGN_OUT_DAYS * 24 * 60 * 60 });
    for (const read of [value, Buffer.from(value, "base64url").toString("latin1")]) {
      for (const secret of [here.refresh_token, here.access_token, here.access_token.split(".")[1]!, here.id, MEMBER_HERE.id]) expect(read).not.toContain(secret);
    }
  });

  it("says that it is lost when it is longer than a browser keeps", async () => {
    world.hold({ ...here, access_token: `${here.access_token}${"x".repeat(4096)}` });
    await leaveWhile("down");
    expect(kept()).toEqual([]);
    expect(reported()).toEqual([{ area: "signOut", step: "keep", status: 503 }]);
  });

  it("asks nobody and keeps nothing when nobody is signed in", async () => {
    for (const name of [...cookies.keys()]) if (name.startsWith("sb-")) cookies.delete(name);
    await leaveWhile("down");
    expect([world.asked, kept()]).toEqual([[], []]);
  });
});

describe("a sign-out that is still to be finished", () => {
  it("ends every sign-in from before it, on every device and however often renewed, and none that began after", async () => {
    let elsewhere = world.signedIn(MEMBER_HERE);
    const nextDoor = world.signedIn(SOMEBODY_ELSE);
    later(1000);
    await leaveWhile("down");
    for (let hour = 0; hour < 2; hour += 1) {
      later(60 * 60 * 1000);
      elsewhere = world.renewed(elsewhere);
      here = world.renewed(here);
    }
    const after = world.signedIn(MEMBER_HERE);
    later(1000);
    expect(signIns()).toHaveLength(3);
    expect(await finish()).toEqual(FINISHED);
    expect(signIns()).toEqual([after.id]);
    expect(signIns(SOMEBODY_ELSE)).toEqual([nextDoor.id]);
    expect([...cookies.keys()]).toEqual(["aj_layout"]);
  });

  it.each(["down", "refused", "page", "empty", "no", "unreachable"] as const)("waits for the next time unless the sign-ins are really gone: %s", async (trouble) => {
    await leaveWhile("down");
    vi.mocked(reportServerError).mockClear();
    world.trouble.database = trouble;
    expect(await finish()).toEqual(UNFINISHED);
    expect(kept()).toHaveLength(1);
    expect(reported()).toMatchObject([{ area: "signOut", step: "finish" }]);
    world.trouble.database = null;
    expect(await finish()).toEqual(FINISHED);
    expect([kept(), signIns()]).toEqual([[], []]);
  });

  it("does nothing to later sign-ins when a copy of what was kept is used again, on this device or another", async () => {
    await leaveWhile("down");
    const copy = cookies.get(UNFINISHED_COOKIE)!;
    await finish();
    const again = world.signedIn(MEMBER_HERE);
    later(1000);
    for (let time = 0; time < 2; time += 1) {
      cookies.set(UNFINISHED_COOKIE, copy);
      expect(await finish()).toEqual(FINISHED);
      expect(signIns()).toEqual([again.id]);
    }
  });

  it.each([UNFINISHED_SIGN_OUT_DAYS, UNFINISHED_SIGN_OUT_DAYS + 1])("is over after its days (%s), and then ends nothing and does not say that it did", async (days) => {
    await leaveWhile("down");
    later(days * 24 * 60 * 60 * 1000);
    world.asked.length = 0;
    expect(await keptSignOut()).toBe("lost");
    expect(await finish()).toEqual(LOST);
    expect([world.asked, kept(), signIns()]).toEqual([[], [], [here.id]]);
  });

  it("is thrown away when it cannot be opened, whoever made it: nobody is asked, and nobody is told that it is finished", async () => {
    await leaveWhile("down");
    const { value } = cookies.get(UNFINISHED_COOKIE)!;
    world.asked.length = 0;
    const ofAnotherVersion = await seal(env.SUPABASE_SERVICE_ROLE_KEY, "ajinkyans unfinished sign-out v1", here.refresh_token);
    for (const spoiled of [ofAnotherVersion, "made-up", "", "%", `${value.slice(0, -4)}AAAA`, value.slice(0, 40)]) {
      cookies.set(UNFINISHED_COOKIE, { value: spoiled });
      expect(await keptSignOut()).toBe("lost");
      expect(await finish()).toEqual(LOST);
      expect(await finish()).toEqual(NONE);
      expect([world.asked, kept(), signIns()]).toEqual([[], [], [here.id]]);
    }
  });

  it("is said to be finished only when every one of them really is", async () => {
    await leaveWhile("down");
    expect(await keptSignOut()).toBe("unfinished");
    cookies.set(`${UNFINISHED_COOKIE}_1`, { value: "made-up" });
    world.trouble.database = "down";
    expect(await keptSignOut()).toBe("unfinished");
    expect(await finish()).toEqual(UNFINISHED);
    expect(kept()).toEqual([UNFINISHED_COOKIE]);
    cookies.set(`${UNFINISHED_COOKIE}_1`, { value: "made-up" });
    world.trouble.database = null;
    expect(await finish()).toEqual(LOST);
    expect([kept(), signIns()]).toEqual([[], []]);
    expect(await keptSignOut()).toBe("none");
  });

  it("goes by whom the sign-in service signed in, not by what a browser says", async () => {
    const victim = world.signedIn(SOMEBODY_ELSE);
    const [head, , signature] = here.access_token.split(".");
    const claims = JSON.parse(Buffer.from(here.access_token.split(".")[1]!, "base64url").toString()) as object;
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: SOMEBODY_ELSE.id, session_id: victim.id })).toString("base64url");
    world.hold({ ...here, access_token: [head, forged, signature].join("."), user: { id: SOMEBODY_ELSE.id } });
    await leaveWhile("down");
    expect(await finish()).toEqual(UNFINISHED);
    expect(signIns(SOMEBODY_ELSE)).toEqual([victim.id]);
  });
});

describe("another member on the same phone", () => {
  const cookiesOf = () => [...cookies].filter(([name]) => name.startsWith("sb-"));

  it("stays signed in while the first one's sign-out is finished", async () => {
    await leaveWhile("down");
    const next = world.signedIn(SOMEBODY_ELSE);
    world.hold(next);
    const held = cookiesOf();
    later(1000);
    expect(await finish()).toEqual(FINISHED);
    expect([signIns(), signIns(SOMEBODY_ELSE), kept()]).toEqual([[], [next.id], []]);
    expect(cookiesOf()).toEqual(held);
  });

  it("can leave one unfinished too: both are kept side by side, and both are finished", async () => {
    await leaveWhile("down");
    world.hold(world.signedIn(SOMEBODY_ELSE));
    later(1000);
    await leaveWhile("page");
    expect(kept()).toHaveLength(2);
    expect(await finish()).toEqual(FINISHED);
    expect([signIns(), signIns(SOMEBODY_ELSE), kept()]).toEqual([[], [], []]);
  });

  it("finds room when many are kept: the oldest makes way, and that is reported", async () => {
    const all = [here.id];
    await leaveWhile("down");
    for (let more = 1; more <= UNFINISHED_SIGN_OUTS; more += 1) {
      const next = world.signedIn(SOMEBODY_ELSE);
      all.push(next.id);
      world.hold(next);
      later(1000);
      vi.mocked(reportServerError).mockClear();
      await leaveWhile("down");
    }
    expect(kept()).toHaveLength(UNFINISHED_SIGN_OUTS);
    expect(reported()).toEqual([{ area: "signOut", step: "keep", status: 503 }]);
    await finish();
    expect([signIns(), signIns(SOMEBODY_ELSE)]).toEqual([[here.id], []]);
  });
});

describe("a phone app, which has its sign-in in the header", () => {
  beforeEach(() => cookies.clear());

  it("signs out everywhere with it", async () => {
    expect(await finish(here.access_token)).toEqual(FINISHED);
    expect(world.loggedOut()).toEqual([{ path: "/auth/v1/logout?scope=global", token: here.access_token }]);
    expect([signIns(), kept()]).toEqual([[], []]);
  });

  it("is told that it is not finished, keeps the same sealed cookie, and finishes it by asking again without a sign-in", async () => {
    world.trouble.logout = "page";
    expect(await finish(here.access_token)).toEqual(UNFINISHED);
    expect(kept()).toHaveLength(1);
    later(1000);
    const after = world.signedIn(MEMBER_HERE);
    later(1000);
    expect(await finish()).toEqual(FINISHED);
    expect([signIns(), kept()]).toEqual([[after.id], []]);
  });
});
