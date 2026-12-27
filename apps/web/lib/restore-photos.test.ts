import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRestoreArgs, planRestore, restoreSets, type Listing } from "./restore-photos.ts";

const [a, b] = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"] as const;
const NOW = Date.UTC(2026, 11, 30);
const listing = (...names: [string, string][]): Listing => new Map(names);
const file = (id: string, name = "thumb.jpg") => `photos/${id}/${name}`;

describe("what the restore command is asked for", () => {
  it("one photograph or all of them, and it only looks unless it is told to restore", () => {
    assert.deepEqual(parseRestoreArgs(["--", `--photo=${a}`]), { ok: true, photo: a, set: null, replace: false, restore: false });
    assert.deepEqual(parseRestoreArgs(["--all", "--set=2026-12-21", "--replace", "--restore"]), { ok: true, photo: null, set: "2026-12-21", replace: true, restore: true });
  });

  it("refuses anything unclear", () => {
    for (const argv of [[], ["--restore"], ["--all", `--photo=${a}`], ["--photo=../x"], ["--all", "--set=yesterday"], ["--all", "--force"], ["--all", "--replace"]])
      assert.equal(parseRestoreArgs(argv).ok, false, argv.join(" "));
  });
});

describe("which weeks it looks in", () => {
  it("every one that can still be there, the newest first, or the one it was given", () => {
    assert.deepEqual(restoreSets(NOW, null), ["2026-12-28", "2026-12-21", "2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23"].map((day) => `sets/${day}/`));
    assert.deepEqual(restoreSets(NOW, "2026-12-14"), ["sets/2026-12-14/"]);
  });
});

describe("what it brings back", () => {
  const sets = [
    { folder: "sets/2026-12-28/", files: listing([file(a), "new"]) },
    { folder: "sets/2026-12-21/", files: listing([file(a), "old"], [file(b), "b"], [file(b, "master.jpg"), "bm"]) },
  ];

  it("each missing file from the newest week that has it", () => {
    assert.deepEqual(planRestore({ sets, live: listing(), wanted: new Set([a, b]), replace: false }), [
      { from: `sets/2026-12-28/${file(a)}`, to: file(a), etag: "new" },
      { from: `sets/2026-12-21/${file(b)}`, to: file(b), etag: "b" },
      { from: `sets/2026-12-21/${file(b, "master.jpg")}`, to: file(b, "master.jpg"), etag: "bm" },
    ]);
  });

  it("nothing a member or an admin removed: only photographs the database still shows", () => {
    const plan = planRestore({ sets, live: listing(), wanted: new Set([a]), replace: false });
    assert.deepEqual(plan.map(({ to }) => to), [file(a)]);
  });

  it("leaves a file that is there alone, unless it is told to replace, and then only one that is different", () => {
    const live = listing([file(a), "changed"], [file(b), "b"]);
    const change = (replace: boolean) => planRestore({ sets, live, wanted: new Set([a, b]), replace }).map(({ to }) => to);
    assert.deepEqual(change(false), [file(b, "master.jpg")]);
    assert.deepEqual(change(true), [file(a), file(b, "master.jpg")]);
  });

  it("never a file with a name the app does not use", () => {
    const odd = [{ folder: "sets/2026-12-28/", files: listing([`photos/${a}/../../x`, "x"], [`photos/${a}/page.html`, "x"]) }];
    assert.deepEqual(planRestore({ sets: odd, live: listing(), wanted: new Set([a]), replace: false }), []);
  });
});
