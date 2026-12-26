import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diagnosticEventSchema } from "@ajinkyans/core/diagnostic-schema";
import { DIAGNOSTIC_LIMITS, type DiagnosticEvent } from "@ajinkyans/core/diagnostics";
import { readEnvelope } from "./diagnostics-relay.ts";
import { sentrySender } from "./diagnostics-sentry.ts";
import type { Trail } from "./diagnostics-web.ts";

const SCRIPT = "https://ajinkyans.com/_next/static/chunks/v2-AbC123.js";
const trail: Trail = { release: "58df1bf", crumbs: [{ category: "uploadStarted", timestamp: 1_790_000_000 }] };

/** An error as a phone makes it: thrown in one of our scripts, or in whichever `file` is given. */
function broken(message: string, { file = SCRIPT, line = 1, type = TypeError }: { file?: string; line?: number; type?: ErrorConstructor } = {}) {
  const error = new type(message);
  error.stack = `${error.name}: ${message}\n    at e.render (${file}:${line}:4821)\n    at t (${file}:${line}:77)`;
  return error;
}

function sender(random = () => 0) {
  const posted: string[] = [];
  const send = sentrySender({ post: (body) => void posted.push(body), random });
  return { send, posted, events: () => posted.map((body) => readEnvelope(body) as DiagnosticEvent) };
}

describe("what the browser sends to Sentry", () => {
  it("is one report for one error in a screen: what broke, where in the code, and in which version", () => {
    const { send, events } = sender();
    send({ area: "screen", error: broken("Cannot read properties of undefined (reading 'map')") }, trail);
    assert.equal(events().length, 1);
    const [event] = events();
    assert.equal(event?.release, "58df1bf");
    assert.deepEqual(event?.tags, { area: "screen", side: "browser" });
    assert.deepEqual(event?.breadcrumbs, trail.crumbs);
    const [error] = event?.exception.values ?? [];
    assert.equal(error?.value, "Cannot read properties of undefined (reading 'map')");
    // The last is where it was thrown.
    assert.deepEqual(error?.stacktrace?.frames?.at(-1), { filename: "app:///_next/static/chunks/v2-AbC123.js", function: "e.render", lineno: 1, colno: 4821 });
  });

  it("holds nothing personal, though the error does", () => {
    const { send, posted } = sender();
    const personal = ["Rahul Patil", "rahul@example.com", "IMG_2031.jpg", "/s/FamilyToken", "code=9f8e7d"];
    const error = broken(personal.join(" "), { file: `https://ajinkyans.com/s/FamilyToken?code=9f8e7d`, type: Error });
    Object.assign(error, { details: personal, cause: new Error(personal.join()) });
    send({ area: "upload", step: "answer", status: 503, error }, trail);
    assert.equal(posted.length, 1);
    for (const words of personal) assert.equal(posted[0]?.includes(words), false, words);
  });

  it("is what the server takes for a report", () => {
    const { send, posted } = sender();
    send({ area: "signIn", step: "provider", code: "flow_state_expired" }, trail);
    const [, , body] = (posted[0] ?? "").split("\n");
    assert.ok(diagnosticEventSchema.safeParse(JSON.parse(body ?? "")).success);
  });

  it("is sent once for the same fault, however often it comes back", () => {
    const { send, posted } = sender();
    for (let again = 0; again < 50; again += 1) send({ area: "screen", error: broken("Load failed") }, trail);
    assert.equal(posted.length, 1);
  });

  it("stops at the limit for one page, whatever goes on breaking", () => {
    const { send, posted } = sender();
    for (let line = 1; line < 50; line += 1) send({ area: "screen", error: broken("Load failed", { line }) }, trail);
    assert.equal(posted.length, DIAGNOSTIC_LIMITS.perPage);
  });

  it("is only the share of them that is asked for", () => {
    const { send, posted } = sender(() => DIAGNOSTIC_LIMITS.share);
    send({ area: "screen", error: broken("Load failed") }, trail);
    assert.equal(posted.length, 0);
  });

  it("leaves out what is not ours to mend: a browser extension's error, and a request the member walked away from", () => {
    const { send, posted } = sender();
    send({ area: "screen", error: broken("Load failed", { file: "chrome-extension://abc/content.js" }) }, trail);
    send({ area: "promise", error: Object.assign(broken("The operation was aborted"), { name: "AbortError" }) }, trail);
    assert.equal(posted.length, 0);
  });

  it("leaves out what the framework throws to itself, to go to another page or to say there is none", () => {
    const { send, posted } = sender();
    for (const digest of ["NEXT_REDIRECT;replace;/s/FamilyToken;307;", "NEXT_NOT_FOUND", "NEXT_HTTP_ERROR_FALLBACK;404"]) {
      send({ area: "promise", error: Object.assign(broken(digest), { digest }) }, trail);
    }
    assert.equal(posted.length, 0);
    // What the server marks an error of its own with is a plain number, and that one did break.
    send({ area: "screen", error: Object.assign(broken("Load failed"), { digest: "2338104" }) }, trail);
    assert.equal(posted.length, 1);
  });

  it("still tells of a promise that failed with no error at all", () => {
    const { send, events } = sender();
    send({ area: "promise", error: "Rahul Patil" }, trail);
    assert.deepEqual(events()[0]?.exception.values.map(({ type }) => type), ["RejectionError"]);
  });
});
