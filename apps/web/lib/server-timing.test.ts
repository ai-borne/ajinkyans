import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createTimingLog,
  runWithTimingLog,
  supabaseMetricName,
  timed,
  timedSupabaseFetch,
  withServerTiming,
} from "./server-timing.ts";

const ID = "0b0e8b2c-0000-4000-8000-000000000001";

describe("metric names for database calls", () => {
  it("names a call by its kind and its table or function, never by an id or a query value", () => {
    assert.equal(supabaseMetricName(`https://x.supabase.co/auth/v1/user`), "auth-user");
    assert.equal(supabaseMetricName(`https://x.supabase.co/auth/v1/token?grant_type=refresh_token`), "auth-token");
    assert.equal(supabaseMetricName(`https://x.supabase.co/auth/v1/.well-known/jwks.json`), "auth-jwks");
    assert.equal(supabaseMetricName(`https://x.supabase.co/rest/v1/rpc/vouching_enabled`), "rpc-vouching_enabled");
    assert.equal(supabaseMetricName(`https://x.supabase.co/rest/v1/profiles?id=eq.${ID}&select=*`), "db-profiles");
  });

  it("falls back to one fixed word for anything it does not recognise, so no id can leak into a header", () => {
    assert.equal(supabaseMetricName(`https://x.supabase.co/storage/v1/object/${ID}`), "supabase-other");
    assert.equal(supabaseMetricName(`https://x.supabase.co/rest/v1/${ID}`), "supabase-other");
    assert.equal(supabaseMetricName(`https://x.supabase.co/auth/v1/admin/users/${ID}`), "auth-admin");
    assert.equal(supabaseMetricName("not a url"), "supabase-other");
  });
});

describe("the timing log", () => {
  it("writes each step as a Server-Timing entry with its duration in milliseconds", () => {
    const log = createTimingLog();
    log.record("auth-user", 12.345);
    assert.equal(log.header(), "auth-user;dur=12.3");
  });

  it("adds up repeated steps and says how many calls they were", () => {
    const log = createTimingLog();
    log.record("db-photos", 100);
    log.record("db-photos", 50);
    assert.equal(log.header(), 'db-photos;dur=150;desc="2 calls"');
  });

  it("keeps a description, such as which storage path was used, apart from the call count", () => {
    const log = createTimingLog();
    log.record("r2-read", 590, "s3");
    log.record("r2-read", 10, "binding");
    assert.equal(log.header(), 'r2-read;dur=590;desc="s3", r2-read;dur=10;desc="binding"');
  });

  it("keeps the names and descriptions to safe characters, so a value can never break out of the header", () => {
    const log = createTimingLog();
    log.record('bad name";x=1', 1, 'a"b\\c\r\nSet-Cookie: x');
    const header = log.header();
    assert.doesNotMatch(header, /[\r\n\\]/);
    assert.equal(header.split(";").length, 3);
    assert.doesNotMatch(header, /name"/);
  });

  it("caps the number of entries so the header stays small", () => {
    const log = createTimingLog();
    for (let index = 0; index < 100; index += 1) log.record(`step-${index}`, 1);
    assert.ok(log.header().split(", ").length <= 24);
  });

  it("ignores a duration that is not a finite, non-negative number", () => {
    const log = createTimingLog();
    log.record("a", Number.NaN);
    log.record("b", -5);
    log.record("c", Number.POSITIVE_INFINITY);
    assert.equal(log.header(), "");
  });
});

describe("timed", () => {
  it("records how long the step took under the request's log, and returns the step's result", async () => {
    const log = createTimingLog();
    let clock = 0;
    const result = await runWithTimingLog(log, () =>
      timed("r2-write", "binding", async () => {
        clock += 40;
        return "done";
      }, () => clock),
    );
    assert.equal(result, "done");
    assert.equal(log.header(), 'r2-write;dur=40;desc="binding"');
  });

  it("still records the time when the step throws, and passes the error on", async () => {
    const log = createTimingLog();
    let clock = 0;
    await runWithTimingLog(log, async () => {
      await assert.rejects(
        timed("r2-read", "s3", async () => {
          clock += 7;
          throw new Error("storage");
        }, () => clock),
        /storage/,
      );
    });
    assert.equal(log.header(), 'r2-read;dur=7;desc="s3"');
  });

  it("just runs the step when no request is being timed, as in a script or a test", async () => {
    assert.equal(await timed("x", "", async () => 5), 5);
  });

  it("keeps two requests' logs apart when they overlap", async () => {
    const first = createTimingLog();
    const second = createTimingLog();
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    await Promise.all([
      runWithTimingLog(first, async () => {
        await wait(5);
        await timed("one", "", async () => wait(1));
      }),
      runWithTimingLog(second, async () => {
        await timed("two", "", async () => wait(1));
      }),
    ]);
    assert.match(first.header(), /^one;/);
    assert.match(second.header(), /^two;/);
  });
});

describe("timedSupabaseFetch", () => {
  it("times a database call under its metric name and returns the response untouched", async () => {
    const log = createTimingLog();
    const response = new Response("ok");
    const original = globalThis.fetch;
    globalThis.fetch = (async () => response) as typeof fetch;
    try {
      const got = await runWithTimingLog(log, () => timedSupabaseFetch("https://x.supabase.co/rest/v1/profiles?id=eq.1"));
      assert.equal(got, response);
    } finally {
      globalThis.fetch = original;
    }
    assert.match(log.header(), /^db-profiles;dur=/);
  });

  it("names a call made with a Request object the same way", async () => {
    const log = createTimingLog();
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response("ok")) as typeof fetch;
    try {
      await runWithTimingLog(log, () => timedSupabaseFetch(new Request("https://x.supabase.co/auth/v1/user")));
    } finally {
      globalThis.fetch = original;
    }
    assert.match(log.header(), /^auth-user;dur=/);
  });
});

describe("withServerTiming", () => {
  const request = new Request("https://example.test/archive");

  it("adds a Server-Timing header with the whole request and every timed step", async () => {
    const handler = withServerTiming(async () => {
      await timed("db-profiles", "", async () => undefined);
      return new Response("page", { status: 200, headers: { "content-type": "text/html" } });
    });
    const response = await handler(request);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "page");
    assert.equal(response.headers.get("content-type"), "text/html");
    const header = response.headers.get("server-timing") ?? "";
    assert.match(header, /^total;dur=[\d.]+, db-profiles;dur=[\d.]+$/);
  });

  it("works on a response whose headers cannot be changed, such as a redirect", async () => {
    const handler = withServerTiming(async () => Response.redirect("https://example.test/archive", 307));
    const response = await handler(request);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "https://example.test/archive");
    assert.match(response.headers.get("server-timing") ?? "", /^total;dur=/);
  });

  it("keeps a Server-Timing header the response already had", async () => {
    const handler = withServerTiming(async () => new Response("x", { headers: { "server-timing": "cdn;dur=1" } }));
    const header = (await handler(request)).headers.get("server-timing") ?? "";
    assert.match(header, /^cdn;dur=1, total;dur=/);
  });

  it("adds nothing when it is switched off", async () => {
    const handler = withServerTiming(async () => new Response("x"), { off: true });
    assert.equal((await handler(request)).headers.get("server-timing"), null);
  });

  it("does not hide an error from the handler", async () => {
    const handler = withServerTiming(async () => {
      throw new Error("boom");
    });
    await assert.rejects(handler(request), /boom/);
  });
});
