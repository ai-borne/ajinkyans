import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { JSON_BODY_MAX_BYTES, shareRequestSchema } from "@ajinkyans/core";
import { readJson } from "./limited-body.ts";
import { appSourceFiles } from "./source-files.ts";

// The one way a route reads JSON: never more than JSON_BODY_MAX_BYTES of it, and then only what its schema names.
const address = "https://ajinkyans.com/api/v1/shares";
const good = { kind: "batch", batchYear: 1998 };
const ask = (body: BodyInit | null, headers: Record<string, string> = {}) => readJson(new Request(address, { method: "POST", body, headers, duplex: "half" } as RequestInit), shareRequestSchema);

function endless() {
  const chunk = new TextEncoder().encode(" ".repeat(1024));
  const sent = { bytes: 0 };
  const body = new ReadableStream<Uint8Array>({ pull: (to) => ((sent.bytes += chunk.byteLength), to.enqueue(chunk)) }, { highWaterMark: 0 });
  return { body, sent };
}

describe("a JSON body", () => {
  it("is handed over when it is what the schema asks for", async () => {
    assert.deepEqual(await ask(JSON.stringify(good)), { ok: true, data: good });
  });

  it("is refused with a 400 when it is no JSON, is not there, is of another shape, or names a field nobody asked for", async () => {
    const odd = ["", "not json", "null", "[]", "7", '"batch"', "{}", JSON.stringify({ ...good, extra: 1 }), '{"kind":"batch","batchYear":1998,"__proto__":{"admin":true}}', '{"kind":"batch","batchYear":1998,"constructor":{}}', JSON.stringify({ ...good, batchYear: { toString: 1 } })];
    for (const body of [null, ...odd]) assert.deepEqual(await ask(body), { ok: false, status: 400 }, String(body));
  });

  it("is given up as soon as it passes the limit, when it does not say how long it is", async () => {
    const { body, sent } = endless();
    assert.deepEqual(await ask(body), { ok: false, status: 413 });
    assert.ok(sent.bytes <= JSON_BODY_MAX_BYTES + 4 * 1024, `${sent.bytes} bytes were read`);
  });

  it("is not read at all when it says itself that it is too long", async () => {
    const { body, sent } = endless();
    assert.deepEqual(await ask(body, { "content-length": String(JSON_BODY_MAX_BYTES + 1) }), { ok: false, status: 413 });
    assert.equal(sent.bytes, 0);
  });

  it("may be exactly as long as the limit", async () => {
    const text = JSON.stringify(good);
    assert.equal((await ask(text + " ".repeat(JSON_BODY_MAX_BYTES - text.length))).ok, true);
    assert.deepEqual(await ask(text + " ".repeat(JSON_BODY_MAX_BYTES - text.length + 1)), { ok: false, status: 413 });
  });
});

describe("the server's code", () => {
  it("reads what a request carries in the readers with a limit, and nowhere else", () => {
    const root = join(import.meta.dirname, "..");
    const readers = ["lib/diagnostics-endpoint.ts", "lib/limited-body.ts", "lib/upload-form.ts"];
    const madeUp = /-fixtures\.ts$/;
    const reads = /\b(?:request|asked|req)(?:\.clone\(\))?\.(?:json|text|formData|arrayBuffer|blob|bytes|body)\b/;
    const found = [...appSourceFiles(root), join(root, "middleware.ts"), join(root, "worker.ts")].filter((file) => reads.test(readFileSync(file, "utf8"))).map((file) => relative(root, file)).filter((file) => !madeUp.test(file));
    assert.deepEqual(found.sort(), readers);
  });
});
