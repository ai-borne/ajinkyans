import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { backfillUsage, parseBackfillArgs } from "./backfill-args.ts";

const ID = "40255fcd-803a-4dd1-9fe6-826b68c69526";
const OTHER = "1bfa25e2-e315-46dd-b438-16ffd38c1e25";

describe("reading the backfill command line", () => {
  it("is a dry run with nothing to fix when no option is given", () => {
    assert.deepEqual(parseBackfillArgs([]), { ok: true, apply: false, fixOrientation: {} });
  });

  it("applies only when --apply is given", () => {
    assert.deepEqual(parseBackfillArgs(["--apply"]), { ok: true, apply: true, fixOrientation: {} });
  });

  it("reads one or more photographs to turn, each as an id and an EXIF orientation", () => {
    const parsed = parseBackfillArgs([`--fix-orientation=${ID}:6`, `--fix-orientation=${OTHER}:3`]);
    assert.deepEqual(parsed, { ok: true, apply: false, fixOrientation: { [ID]: 6, [OTHER]: 3 } });
  });

  it("keeps a fix a dry run unless --apply is also given, whatever the order", () => {
    const fix = `--fix-orientation=${ID}:6`;
    for (const [args, apply] of [[[fix], false], [["--apply", fix], true], [[fix, "--apply"], true]] as const) {
      const parsed = parseBackfillArgs([...args]);
      assert.ok(parsed.ok);
      assert.equal(parsed.ok && parsed.apply, apply);
    }
  });

  it("accepts the lone -- that pnpm passes on before the options, as the usage line shows them", () => {
    assert.deepEqual(parseBackfillArgs(["--", "--apply"]), { ok: true, apply: true, fixOrientation: {} });
    assert.deepEqual(parseBackfillArgs(["--", `--fix-orientation=${ID}:6`]), { ok: true, apply: false, fixOrientation: { [ID]: 6 } });
    assert.deepEqual(parseBackfillArgs(["--"]), { ok: true, apply: false, fixOrientation: {} });
  });

  it("refuses a -- anywhere but first, and a second one", () => {
    assert.equal(parseBackfillArgs(["--apply", "--"]).ok, false);
    assert.equal(parseBackfillArgs(["--", "--"]).ok, false);
  });

  it("writes an id in lower case, as the database does", () => {
    const parsed = parseBackfillArgs([`--fix-orientation=${ID.toUpperCase()}:8`]);
    assert.deepEqual(parsed, { ok: true, apply: false, fixOrientation: { [ID]: 8 } });
  });

  for (const [name, args] of [
    ["an unknown option", ["--force"]],
    ["a bare argument", ["everything"]],
    ["a fix with no value", ["--fix-orientation"]],
    ["a fix with an empty value", ["--fix-orientation="]],
    ["a fix with no orientation", [`--fix-orientation=${ID}`]],
    ["an id that is only the start of one", ["--fix-orientation=40255fcd:6"]],
    ["an id that is not an id", ["--fix-orientation=../../etc/passwd:6"]],
    ["an orientation of 1, which has nothing to fix", [`--fix-orientation=${ID}:1`]],
    ["an orientation of 0", [`--fix-orientation=${ID}:0`]],
    ["an orientation of 9", [`--fix-orientation=${ID}:9`]],
    ["an orientation that is not a whole number", [`--fix-orientation=${ID}:6.5`], ],
    ["an orientation in words", [`--fix-orientation=${ID}:six`]],
    ["the same photograph twice", [`--fix-orientation=${ID}:6`, `--fix-orientation=${ID}:8`]],
    ["--apply given twice", ["--apply", "--apply"]],
  ] as const) {
    it(`refuses ${name}, and says how to use the command`, () => {
      const parsed = parseBackfillArgs([...args]);
      assert.equal(parsed.ok, false);
      if (!parsed.ok) {
        assert.ok(parsed.message.length > 0);
        assert.match(parsed.message, /--apply/);
        assert.match(parsed.message, /--fix-orientation/);
      }
    });
  }

  it("never repeats what was typed back in its message", () => {
    const parsed = parseBackfillArgs(["--fix-orientation=secret-looking-value"]);
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.doesNotMatch(parsed.message, /secret-looking-value/);
    assert.match(backfillUsage, /dry run/i);
  });
});
