import { GLANCE_GUESS_LIMIT, SHARE_LINK_HOURS, hashIp, hashShareToken, issueShareToken } from "@ajinkyans/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARE_COOKIE } from "@/lib/family-cookie";
import { fakeService, type FakeQuery, type FakeReply } from "@/screen-test/fake-service";
import { GET } from "./route";

// Opening a family link: the token is checked (wrong guesses are counted per hashed address, as for the old link), the
// browser gets a private cookie holding only the link's hash, and the address it lands on never holds the token.
const origin = "https://ajinkyans.test";
const linkId = "00000000-0000-4000-8000-0000000010a1";
let live: boolean;
let failures: number;
let service: ReturnType<typeof fakeService>;
let token: string;
let visitor: string;

vi.mock("@/lib/env", () => ({ workerEnv: () => ({ IP_HASH_SALT: "salt" }) }));
vi.mock("@/lib/http", () => ({ clientIp: () => "203.0.113.9" }));
vi.mock("@/lib/family-service", () => ({ familyService: () => service.client }));

function reply(query: FakeQuery): FakeReply {
  if (query.rpc === "share_link_header") {
    return { data: live ? [{ sharer_username: "Ravi", sharer_passout_year: 1998, kind: "batch", batch_year: 1998 }] : [] };
  }
  if (query.table === "glance_guesses" && query.steps[0]?.[0] === "select") {
    // Each wrong guess a second ago: inside the window, and never later than the route's own "now".
    return { data: Array.from({ length: failures }, () => ({ client_hash: visitor, created_at: new Date(Date.now() - 1000).toISOString() })) };
  }
  return { data: null };
}

beforeEach(async () => {
  live = true;
  failures = 0;
  service = fakeService(reply);
  token = (await issueShareToken({ secret: "secret", linkId })).token;
  visitor = await hashIp("203.0.113.9", "salt");
});

const open = (value = token) => GET(new Request(`${origin}/s/${value}`), { params: Promise.resolve({ token: value }) });
const guessesWritten = () => service.queries.filter((query) => query.table === "glance_guesses" && query.steps[0]?.[0] === "insert");

describe("opening a family link", () => {
  it("sets a private cookie holding only the link's hash and sends the browser to /shared, without the token", async () => {
    const response = await open();
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/shared");
    expect(location.search).toBe("");
    expect(response.headers.get("location")).not.toContain(token);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${SHARE_COOKIE}=${await hashShareToken(token)}`);
    expect(cookie).not.toContain(token);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/Path=\//i);
    expect(cookie).toContain(`Max-Age=${SHARE_LINK_HOURS * 60 * 60}`);
    expect(service.queries.find((query) => query.rpc === "share_link_header")?.args).toEqual({ p_token_hash: await hashShareToken(token) });
  });

  it("is private, unindexed and sends no referrer", async () => {
    for (const response of [await open(), await open("x".repeat(43))]) {
      expect(response.headers.get("x-robots-tag")).toBe("noindex, noimageindex, noarchive");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("counts a revoked, expired or unknown link as a wrong guess, sets no cookie and says it has ended", async () => {
    live = false;
    const response = await open();
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("notice")).toBe("ended");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(guessesWritten()).toHaveLength(1);
  });

  it("does not even ask the database about something that is not a token, but still counts it", async () => {
    const response = await open("not-a-token");
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("notice")).toBe("ended");
    expect(service.queries.some((query) => query.rpc === "share_link_header")).toBe(false);
    expect(guessesWritten()).toHaveLength(1);
  });

  it("stops checking after too many wrong guesses from one address, even for a good token", async () => {
    failures = GLANCE_GUESS_LIMIT;
    const response = await open();
    expect(new URL(response.headers.get("location") ?? "").searchParams.get("notice")).toBe("limited");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(service.queries.some((query) => query.rpc === "share_link_header")).toBe(false);
  });

  it("sends the browser to /shared with no cookie when anything goes wrong", async () => {
    service = fakeService(() => "throws");
    const response = await open();
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/shared");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
