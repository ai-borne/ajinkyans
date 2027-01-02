// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JSON_BODY_MAX_BYTES, MAX_UPLOAD_REQUEST_BYTES } from "@ajinkyans/core";
import { DIAGNOSTIC_LIMITS } from "@ajinkyans/core/diagnostics";

// Every address of the site that changes something, found by itself and asked for real, by a member everybody trusts. Only the services
// behind the server are made up. A new route that reads a body is found here, and has to be in the list below, or this fails.
const { ID, roomy } = vi.hoisted(() => ({ ID: "0b0e8b2c-0000-4000-8000-000000000001", roomy: { limit: async () => ({ success: true }) } }));

// Stands in for the database's client: every question is answered with one well-behaved row.
const { client } = vi.hoisted(() => {
  // Some questions are answered with a list, some with a row: this is both.
  const row = Object.assign([{ id: ID, school_number: "1204" }], { id: ID, status: "vouched", role: "admin", school_number: "1204" });
  const question: unknown = new Proxy(() => question, {
    get: (_target, name) => (name === "then" ? (done: (answer: unknown) => unknown) => Promise.resolve({ data: row, error: null }).then(done) : () => question),
  });
  return { client: { from: () => question, rpc: (name: string) => (name === "vouching_enabled" ? Promise.resolve({ data: true, error: null }) : name === "remove_tag" ? Promise.resolve({ data: ID, error: null }) : question), auth: { admin: { deleteUser: async () => ({ error: null }) }, signOut: async () => ({ error: null }) } } };
});
vi.mock("@/lib/http", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
  clientIp: () => "203.0.113.7",
  authedClient: async () => ({ client, userId: ID, email: null, googleEmail: null, appleSubject: null }),
  createServiceClient: () => client,
  createSupabaseServer: async () => client,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: vi.fn(), delete: vi.fn() }) }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: async () => true, turnstileCookieName: () => "check", signLoginClearance: async () => "passed" }));
vi.mock("@/lib/diagnostics-server", () => ({ reportServerError: vi.fn() }));
vi.mock("@/lib/diagnostics-relay", async (original) => ({ ...(await original<object>()), liveRelay: () => ({ send: async () => undefined }) }));
vi.mock("@/lib/env", () => ({
  workerEnv: () => ({ SUPABASE_URL: "https://db.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", TURNSTILE_SECRET: "secret", IP_HASH_SALT: "salt", GLANCE_TOKEN_SECRET: "family", SENTRY_DSN: "https://key@sentry.test/1", DIAGNOSTICS_PER_ADDRESS: roomy, DIAGNOSTICS_IN_ALL: roomy, PHOTOS_BUCKET: { delete: async () => undefined } }),
  configured: () => true,
  siteUrl: () => "https://ajinkyans.test",
  afterResponse: () => undefined,
}));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
const CHANGES = ["POST", "PUT", "PATCH", "DELETE"] as const;
const files = import.meta.glob<Partial<Record<(typeof CHANGES)[number], Handler>>>("/app/**/route.ts");
const params = Promise.resolve({ id: ID, variant: "thumb", token: "x" });

// What each route that reads a JSON body is really sent by our pages.
const SENT: Record<string, object> = {
  "/app/api/v1/account/delete/route.ts POST": { schoolNumber: "1204", turnstileToken: "proof" },
  "/app/api/v1/auth/turnstile/route.ts POST": { token: "proof", action: "login" },
  "/app/api/v1/notification-choices/route.ts PUT": { tagEmail: true },
  "/app/api/v1/photos/[id]/tags/route.ts DELETE": { tagId: ID },
  "/app/api/v1/photos/[id]/tags/route.ts POST": { schoolNumbers: "1204, 1205" },
  "/app/api/v1/photos/gone/route.ts POST": { photoIds: [ID] },
  "/app/api/v1/shares/route.ts POST": { kind: "batch", batchYear: 1998 },
  "/app/api/v1/uploads/check/route.ts POST": { token: "proof" },
  "/app/api/v1/vouches/route.ts POST": { subjectId: ID, turnstileToken: "proof" },
};
// The two that take something else, each with a limit of its own.
const OWN_LIMIT: Record<string, number> = {
  "/app/api/v1/diagnostics/route.ts POST": DIAGNOSTIC_LIMITS.bytes,
  "/app/api/v1/uploads/route.ts POST": MAX_UPLOAD_REQUEST_BYTES,
};
const A_LITTLE_MORE = 256 * 1024;

const changing: { name: string; ask: (body: BodyInit | null, headers?: Record<string, string>) => Promise<Response> }[] = [];
for (const [file, load] of Object.entries(files)) {
  const route = await load();
  for (const method of CHANGES) {
    const handler = route[method];
    if (!handler) continue;
    const ask = (body: BodyInit | null, headers: Record<string, string> = {}) =>
      handler(new Request(`https://ajinkyans.test${file.slice(4, -"/route.ts".length).replace("[id]", ID)}`, { method, body, headers, duplex: "half" } as RequestInit), { params });
    changing.push({ name: `${file} ${method}`, ask });
  }
}

/** A body longer than any route takes, and how much of it was asked for. */
const LONG = 8 * 1024 * 1024;
function endless() {
  const chunk = new TextEncoder().encode(" ".repeat(1024));
  const sent = { bytes: 0 };
  let first = true;
  // It begins as the first photograph of an upload would, so that the reader of a form has something to go on with.
  const begin = new TextEncoder().encode(`--x\r\nContent-Disposition: form-data; name="master"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`);
  const next = () => (first ? ((first = false), begin) : chunk);
  const pull = (to: ReadableStreamDefaultController<Uint8Array>) => (sent.bytes >= LONG ? to.close() : ((sent.bytes += chunk.byteLength), to.enqueue(next())));
  return { sent, body: new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 }) };
}

beforeEach(() => vi.clearAllMocks());

describe("every address that changes something", () => {
  it("is found, and those that read a body are the ones listed here", async () => {
    expect(changing.length).toBeGreaterThan(15);
    const readers: string[] = [];
    for (const { name, ask } of changing) {
      const { body, sent } = endless();
      await ask(body, { "content-type": "multipart/form-data; boundary=x" });
      if (sent.bytes > 0) readers.push(name);
    }
    expect(readers.sort()).toEqual([...Object.keys(SENT), ...Object.keys(OWN_LIMIT)].sort());
  });

  it.each(changing)("$name stops reading a body that goes on and on, and refuses it", async ({ name, ask }) => {
    const { body, sent } = endless();
    const answer = await ask(body, { "content-type": "multipart/form-data; boundary=x" });
    expect(sent.bytes).toBeLessThanOrEqual(name in OWN_LIMIT ? OWN_LIMIT[name]! + A_LITTLE_MORE : JSON_BODY_MAX_BYTES + 4 * 1024);
    // An upload cut off in the middle is no form any more, which it says instead.
    if (sent.bytes > 0) expect(answer.status).toBe(name === "/app/api/v1/uploads/route.ts POST" ? 400 : 413);
  });

  it.each(changing)("$name does not start on a body that says it is too long", async ({ ask }) => {
    const { body, sent } = endless();
    await ask(body, { "content-length": String(60 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x" });
    expect(sent.bytes).toBe(0);
  });
});

describe("every address that reads JSON", () => {
  const readers = changing.filter(({ name }) => name in SENT);
  const refused = [400, 403];

  it.each(readers)("$name takes what our pages send", async ({ name, ask }) => {
    const { status } = await ask(JSON.stringify(SENT[name]));
    expect([200, 202, 503], String(status)).toContain(status);
  });

  it.each(readers)("$name refuses a field nobody asked for", async ({ name, ask }) => {
    const text = JSON.stringify(SENT[name]);
    for (const extra of ['"extra":1', '"__proto__":{"admin":true}', '"constructor":{"prototype":{}}']) expect((await ask(text.replace("{", `{${extra},`))).status, extra).toBe(400);
  });

  it.each(readers)("$name refuses a field of the wrong shape, and never fails on it", async ({ name, ask }) => {
    for (const field of Object.keys(SENT[name]!)) {
      for (const odd of [{ toString: 1 }, [{ toString: 1 }], [[]], {}, 7, null]) {
        const { status } = await ask(JSON.stringify({ ...SENT[name], [field]: odd }));
        // A number typed wrongly is the member's to put right; anything else is refused as it is.
        expect(refused, `${field} ${JSON.stringify(odd)}: ${status}`).toContain(status);
      }
    }
    for (const body of ["", "not json", "null", "[]", "7"]) expect(refused).toContain((await ask(body)).status);
  });
});
