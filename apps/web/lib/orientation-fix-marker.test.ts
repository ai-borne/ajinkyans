import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkFix, encodeMarker, parseMarker, sha256Hex } from "./orientation-fix-marker.ts";

const bytes = (...values: number[]) => new Uint8Array(values);
const stored = bytes(1, 2, 3);
const turned = bytes(4, 5, 6);

async function marker(orientation: 1 | 3 | 6 | 8 = 6) {
  return encodeMarker({ orientation, before: await sha256Hex(stored), after: await sha256Hex(turned) });
}

describe("sha256Hex", () => {
  it("is the usual SHA-256 in lower-case hex", async () => {
    assert.equal(await sha256Hex(new Uint8Array()), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});

describe("the marker", () => {
  it("keeps only the orientation and two hashes: no key, address or name", async () => {
    const text = new TextDecoder().decode(await marker());
    assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ["after", "before", "orientation"]);
  });

  it("reads back what was written", async () => {
    assert.deepEqual(parseMarker(await marker(8)), { orientation: 8, before: await sha256Hex(stored), after: await sha256Hex(turned) });
  });

  it("refuses anything that is not exactly that shape", async () => {
    const good = JSON.parse(new TextDecoder().decode(await marker()));
    const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
    for (const bad of [
      bytes(),
      new TextEncoder().encode("not json"),
      encode(null),
      encode([]),
      encode({ ...good, orientation: 9 }),
      encode({ ...good, orientation: "6" }),
      encode({ ...good, before: "abc" }),
      encode({ ...good, after: good.after.toUpperCase() }),
      encode({ ...good, extra: 1 }),
      encode({ orientation: 6, before: good.before }),
    ]) {
      assert.equal(parseMarker(bad), null);
    }
  });
});

describe("checkFix", () => {
  it("lets a photograph with no marker be fixed", async () => {
    assert.deepEqual(await checkFix(null, stored), { state: "fresh" });
  });

  it("says a photograph is done when its master is the turned one", async () => {
    assert.deepEqual(await checkFix(await marker(6), turned), { state: "done" });
  });

  it("lets an unfinished fix be finished: the master is still the one the marker saw", async () => {
    assert.deepEqual(await checkFix(await marker(6), stored), { state: "unfinished" });
  });

  it("refuses when the master is neither of the two the marker knows", async () => {
    const result = await checkFix(await marker(), bytes(7, 7, 7));
    assert.equal(result.state, "refused");
  });

  it("refuses when the marker cannot be read, rather than guessing", async () => {
    const result = await checkFix(new TextEncoder().encode("{"), stored);
    assert.equal(result.state, "refused");
  });

  it("never puts a hash or a key in a refusal", async () => {
    const hash = await sha256Hex(stored);
    for (const result of [await checkFix(await marker(), bytes(7)), await checkFix(bytes(1), stored)]) {
      assert.equal(result.state, "refused");
      if (result.state === "refused") assert.doesNotMatch(result.reason, new RegExp(`${hash}|[0-9a-f]{32}|photos/`));
    }
  });
});
