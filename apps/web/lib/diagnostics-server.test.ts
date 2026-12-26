import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { reportServerError, reportThrown, withDiagnostics } from "./diagnostics-server.ts";

const PHOTO = "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab";
const ask = (path = `/api/v1/photos/${PHOTO}/tags`) => new Request(`https://ajinkyans.com${path}`, { headers: { cookie: "sb-access-token=abc" } });

function world({ allowed = true } = {}) {
  const sent: DiagnosticEvent[] = [];
  const kept: Promise<unknown>[] = [];
  const options = {
    relay: { send: async (event: DiagnosticEvent) => void sent.push(event) },
    limiter: { limit: async () => ({ success: allowed }) },
    keepGoing: (work: Promise<unknown>) => void kept.push(work),
    release: "58df1bf",
  };
  return { options, sent: async () => (await Promise.all(kept), sent) };
}

describe("what the server reports", () => {
  it("is an answer that says the server failed, once, with the address but no id from it", async () => {
    const { options, sent } = world();
    const response = await withDiagnostics(async () => new Response(null, { status: 503 }), options)(ask());
    assert.equal(response.status, 503);
    const [event, ...others] = await sent();
    assert.equal(others.length, 0);
    assert.deepEqual(event?.tags, { area: "server", side: "server", status: 503, route: "/api/v1/photos/*/tags" });
    assert.doesNotMatch(JSON.stringify(event), /0b1c2d3e|sb-access/);
  });

  it("is not an answer that says the visitor was wrong, or that all is well", async () => {
    for (const status of [200, 302, 400, 401, 404, 429]) {
      const { options, sent } = world();
      await withDiagnostics(async () => new Response(null, { status }), options)(ask());
      assert.deepEqual(await sent(), [], String(status));
    }
  });

  it("is an error that was thrown, and the framework's own answer to it is not told a second time", async () => {
    const { options, sent } = world();
    await withDiagnostics(async () => {
      reportThrown(new TypeError("Load failed"), { routePath: "/api/v1/photos/[id]/tags", routeType: "route" });
      return new Response(null, { status: 500 });
    }, options)(ask());
    const events = await sent();
    assert.equal(events.length, 1);
    assert.deepEqual(events[0]?.tags, { area: "server", side: "server", step: "route", route: "/api/v1/photos/*/tags" });
    assert.equal(events[0]?.exception.values[0]?.value, "Load failed");
  });

  it("is an error that nobody at all caught, which still reaches whoever would have seen it", async () => {
    const { options, sent } = world();
    const broke = new TypeError("Load failed");
    await assert.rejects(withDiagnostics(() => Promise.reject(broke), options)(ask()), broke);
    assert.equal((await sent()).length, 1);
  });

  it("is a failure a route has an ordinary answer for, with the database's code for it", async () => {
    const { options, sent } = world();
    await withDiagnostics(async () => {
      reportServerError({ area: "tags", step: "save", code: "42501" });
      return new Response(null, { status: 400 });
    }, options)(ask());
    assert.deepEqual((await sent()).map(({ tags }) => tags), [{ area: "tags", side: "server", step: "save", code: "42501" }]);
  });

  it("is not what the framework throws to itself, nor a visitor who went away", async () => {
    const { options, sent } = world();
    for (const error of [Object.assign(new Error("words"), { digest: "NEXT_NOT_FOUND" }), Object.assign(new Error("words"), { name: "AbortError" })]) {
      await withDiagnostics(async () => (reportThrown(error, { routePath: "/p/[id]", routeType: "render" }), new Response(null, { status: 404 })), options)(ask());
    }
    assert.deepEqual(await sent(), []);
  });

  it("keeps two requests at the same moment apart", async () => {
    const { options, sent } = world();
    const handler = withDiagnostics(async (request: Request) => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return new Response(null, { status: request.url.endsWith("/feed") ? 503 : 200 });
    }, options);
    await Promise.all([handler(ask("/api/v1/feed")), handler(ask("/api/v1/shares"))]);
    assert.deepEqual((await sent()).map(({ tags }) => tags.route), ["/api/v1/feed"]);
  });

  it("stops when there have been too many, and when nobody can say how many there have been", async () => {
    for (const limiter of [{ limit: async () => ({ success: false }) }, { limit: () => Promise.reject(new Error("words")) }, undefined]) {
      const { options, sent } = world();
      await withDiagnostics(async () => new Response(null, { status: 503 }), { ...options, limiter })(ask());
      assert.deepEqual(await sent(), []);
    }
  });

  it("is nothing when the reports are switched off, or outside a request", async () => {
    const handler = async () => new Response();
    assert.equal(withDiagnostics(handler, { ...world().options, relay: null }), handler);
    reportServerError({ area: "tags" });
  });
});
