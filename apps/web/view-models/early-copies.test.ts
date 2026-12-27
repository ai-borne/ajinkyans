import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MadeCopies } from "@ajinkyans/core";
import { copy } from "../content/copy/index.ts";
import type { DiagnosticReport } from "../lib/diagnostics.ts";
import { HeicFailure } from "../lib/heic-failure.ts";
import { UploadFailure } from "../lib/upload-failure.ts";
import { fakeClock, settle } from "../screen-test/fake-line.ts";
import { createEarlyCopies } from "./early-copies.ts";
import { prepareUpload, sentBytes } from "./prepare-upload.ts";

const DAY = "2019-03-09";
const jpeg = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
const item = (id: string, name = `${id}.heic`) => ({ id, file: new File([`chosen ${id}`], name, { type: "image/heic" }) });
/** The bytes of one photograph's three copies. */
const EACH = 100;

/** A phone whose photographs are opened when a test says so, unless it opens them at once. */
function phone({ maxBytes = 10 * EACH, atOnce = true } = {}) {
  const [opened, dated, shown] = [[] as string[], [] as string[], [] as [string, Blob][]];
  const reported: DiagnosticReport[] = [];
  const waiting: { name: string; finish: () => void }[] = [];
  const fails = new Map<string, Error>();
  let dateFails: Error | null = null;
  const clock = fakeClock();
  const resize = async (file: Blob): Promise<MadeCopies<Blob>> => {
    const { name } = file as File;
    opened.push(name);
    if (!atOnce) await new Promise<void>((finish) => waiting.push({ name, finish }));
    const why = fails.get(name);
    if (why) throw why;
    return { copies: { master: jpeg(EACH - 30), display: jpeg(20), thumb: jpeg(10) }, width: 40, height: 30 };
  };
  const captureDay = async (file: Blob) => {
    dated.push((file as File).name);
    if (dateFails) throw dateFails;
    return DAY;
  };
  const early = createEarlyCopies({ resize, captureDay, show: (id, thumb) => shown.push([id, thumb]), maxBytes });
  return {
    early,
    opened,
    dated,
    shown,
    shownIds: () => shown.map(([id]) => id),
    reported,
    fails,
    clock,
    failDates: (why: Error | null) => void (dateFails = why),
    /** Ends the opening that is going on. */
    finish: async () => {
      waiting.shift()!.finish();
      await soon();
    },
    /** What Post does with one. */
    post: ({ id, file }: ReturnType<typeof item>) =>
      prepareUpload(file, {
        ...early.opening(id, { resize, captureDay }),
        ready: async () => undefined,
        timers: clock.timers,
        report: (report) => void reported.push(report),
      }),
  };
}
const soon = async () => {
  for (let turn = 0; turn < 5; turn += 1) await settle();
};

describe("photographs made ready before Post", () => {
  it("shows each its own picture, and opens the next one only when the last is done", async () => {
    const { early, opened, shownIds, finish } = phone({ atOnce: false });
    for (const id of ["a", "b", "c"]) early.prepare(item(id));
    await soon();
    assert.deepEqual([opened, shownIds()], [["a.heic"], []]);
    await finish();
    assert.deepEqual([opened, shownIds()], [["a.heic", "b.heic"], ["a"]]);
    await finish();
    await finish();
    assert.deepEqual(shownIds(), ["a", "b", "c"]);
  });

  it("gives Post the same copies and the date, with nothing opened or read again", async () => {
    const { early, opened, dated, shown, post } = phone();
    early.prepare(item("a"));
    await soon();
    const photo = await post(item("a"));
    assert.equal(photo.copies.thumb, shown[0]![1]);
    assert.equal(photo.captureDay, DAY);
    assert.deepEqual([opened, dated], [["a.heic"], ["a.heic"]]);
  });

  it("lets Post join the one that is being opened, and leaves those that wait to Post", async () => {
    const { early, opened, post, finish } = phone({ atOnce: false });
    for (const id of ["a", "b"]) early.prepare(item(id));
    await soon();
    early.stopWaiting();
    const posted = post(item("a"));
    await finish();
    assert.equal(sentBytes(await posted), EACH);
    assert.deepEqual(opened, ["a.heic"]);
    const second = post(item("b"));
    await finish();
    assert.equal((await second).captureDay, DAY);
    assert.deepEqual(opened, ["a.heic", "b.heic"]);
  });

  it("starts nothing for one that it has been told of before", async () => {
    const { early, opened, shownIds } = phone();
    early.prepare(item("a"));
    early.prepare(item("a"));
    await soon();
    early.prepare(item("a"));
    await soon();
    assert.deepEqual([opened, shownIds()], [["a.heic"], ["a"]]);
  });

  it("knows nothing of the others, which Post opens as it always did", async () => {
    const { early, opened, post } = phone();
    early.prepare(item("a"));
    await soon();
    await post(item("b", "b.jpg"));
    assert.deepEqual(opened, ["a.heic", "b.jpg"]);
  });

  it("opens no file that Post would refuse without opening it", async () => {
    const { early, opened, shown } = phone();
    early.prepare({ id: "empty", file: new File([], "empty.heic", { type: "image/heic" }) });
    await soon();
    assert.deepEqual([opened, shown], [[], []]);
  });
});

describe("how much is held in memory", () => {
  it("never passes the limit: past it the picture is shown all the same, and Post opens that photograph again", async () => {
    const { early, opened, dated, shownIds, post } = phone({ maxBytes: 2 * EACH });
    for (const id of ["a", "b", "c"]) early.prepare(item(id));
    await soon();
    assert.equal(early.heldBytes(), 2 * EACH);
    assert.deepEqual(shownIds(), ["a", "b", "c"]);
    for (const id of ["a", "b", "c"]) assert.equal(sentBytes(await post(item(id))), EACH);
    assert.deepEqual(opened, ["a.heic", "b.heic", "c.heic", "c.heic"]);
    assert.deepEqual(dated, ["a.heic", "b.heic", "c.heic"], "the date is small enough to keep");
  });

  it("has room again for the next one when one is taken out or handed over", async () => {
    const { early, post, opened } = phone({ maxBytes: EACH });
    early.prepare(item("a"));
    await soon();
    early.forget("a");
    assert.equal(early.heldBytes(), 0);
    early.prepare(item("b"));
    await soon();
    assert.equal(early.heldBytes(), EACH);
    await post(item("b"));
    assert.deepEqual(opened, ["a.heic", "b.heic"]);
  });
});

describe("a photograph that goes before Post", () => {
  it("is not opened if it still waits, and one being opened leaves nothing behind", async () => {
    const { early, opened, shown, finish } = phone({ atOnce: false });
    for (const id of ["a", "b", "c"]) early.prepare(item(id));
    await soon();
    early.keepOnly(["c"]);
    await finish();
    assert.deepEqual([opened, shown, early.heldBytes()], [["a.heic", "c.heic"], [], 0]);
    early.clear();
    await finish();
    assert.deepEqual([shown, early.heldBytes()], [[], 0]);
  });

  it("does not let two be opened at once when others are chosen while it is still being opened", async () => {
    const { early, opened, shownIds, finish } = phone({ atOnce: false });
    early.prepare(item("a"));
    await soon();
    early.clear();
    early.prepare(item("b"));
    await soon();
    assert.deepEqual(opened, ["a.heic"]);
    await finish();
    await finish();
    assert.deepEqual([opened, shownIds()], [["a.heic", "b.heic"], ["b"]]);
  });
});

describe("a photograph that could not be made ready before Post", () => {
  it("is silent about a decoder that did not arrive, does not ask for it again, and leaves it to Post", async () => {
    const { early, opened, fails, shown, reported, clock, post } = phone();
    fails.set("a.heic", new HeicFailure("notLoaded"));
    early.prepare(item("a"));
    await soon();
    assert.deepEqual([opened, shown, reported, clock.left()], [["a.heic"], [], [], []]);
    fails.clear();
    assert.equal((await post(item("a"))).captureDay, DAY);
    assert.deepEqual([opened, reported], [["a.heic", "a.heic"], []]);
  });

  it("goes on with the next one at once", async () => {
    const { early, fails, shownIds } = phone();
    fails.set("a.heic", new HeicFailure("unreadable"));
    fails.set("b.heic", new HeicFailure("notLoaded"));
    for (const id of ["a", "b", "c"]) early.prepare(item(id));
    await soon();
    assert.deepEqual(shownIds(), ["c"]);
  });

  it("is explained and reported by Post, once, and a broken one is not given to the decoder twice", async () => {
    const { early, opened, fails, shown, reported, post } = phone();
    fails.set("a.heic", new HeicFailure("unreadable"));
    early.prepare(item("a"));
    await soon();
    assert.deepEqual([shown, reported], [[], []], "nothing is said before Post");
    await assert.rejects(post(item("a")), { kind: "cannotWork", message: copy.upload.heic });
    assert.deepEqual(opened, ["a.heic"]);
    assert.deepEqual(reported, [{ area: "upload", step: "heic", code: "heic_unreadable" }]);
  });

  it("shows its picture and keeps its copies when only the date could not be read, which Post reads then", async () => {
    const { early, opened, shownIds, failDates, post } = phone();
    failDates(new UploadFailure("tryAgain", copy.upload.dateNotRead));
    early.prepare(item("a"));
    await soon();
    assert.deepEqual(shownIds(), ["a"]);
    failDates(null);
    assert.equal((await post(item("a"))).captureDay, DAY);
    assert.deepEqual(opened, ["a.heic"]);
  });
});
