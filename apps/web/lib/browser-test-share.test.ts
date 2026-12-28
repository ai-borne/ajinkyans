import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CAREFUL_SECONDS_A_TEST, type Times, machineAsked, shareOut, testList, timesFrom } from "./browser-test-share.ts";

// The browser tests are shared between machines by how long they took before. These prove that the times only decide where a test
// runs, and never whether it does.
type Listed = Record<string, Record<string, number>>;

/** Playwright's report for so many tests of each file in each set-up, each taking so many seconds. */
const report = (files: Listed, { status = "skipped", seconds = 0 } = {}) => ({
  errors: [],
  suites: Object.entries(files).map(([file, setUps]) => ({
    title: file,
    specs: Object.entries(setUps).flatMap(([projectName, count]) =>
      Array.from({ length: count }, (_, index) => ({
        title: `test ${index}`,
        file,
        line: index + 1,
        tests: [{ projectName, status, results: [{ duration: seconds * 1000 }] }],
      })),
    ),
  })),
});

const FILES: Listed = {
  "long.spec.ts": { phone: 4, laptop: 4 },
  "middle.spec.ts": { phone: 2, laptop: 2 },
  "short.spec.ts": { phone: 1, laptop: 1, tablet: 3 },
};
const TIMES: Times = {
  "long.spec.ts": { phone: 100, laptop: 90 },
  "middle.spec.ts": { phone: 50, laptop: 40 },
  "short.spec.ts": { phone: 10, laptop: 10, tablet: 20 },
};
const names = (files: Listed) => Object.entries(files).flatMap(([file, setUps]) => Object.keys(setUps).map((project) => `[${project}] › ${file}`)).sort();
const secondsOf = (share: Array<{ seconds: number }>) => share.reduce((sum, { seconds }) => sum + seconds, 0);
const everyLine = (shares: ReturnType<typeof shareOut>) => shares.flatMap((share) => testList(share).split("\n").filter(Boolean)).sort();

describe("sharing the browser tests by time", () => {
  it("puts every file, in every set-up, on exactly one machine, whatever is recorded and however many machines there are", () => {
    const recorded: Record<string, Times> = {
      "the right times": TIMES,
      "no times": {},
      "a deleted file": { ...TIMES, "deleted.spec.ts": { phone: 500 } },
      "a deleted set-up": { ...TIMES, "long.spec.ts": { ...TIMES["long.spec.ts"], watch: 500 } },
      "a file never timed": { "long.spec.ts": { phone: 100, laptop: 90 } },
      "times that are nonsense": { "long.spec.ts": { phone: -5, laptop: Number.NaN }, "middle.spec.ts": { phone: 0, laptop: "9" as unknown as number }, "short.spec.ts": null as unknown as Record<string, number> },
      "one very long file": { ...TIMES, "long.spec.ts": { phone: 100_000, laptop: 90 } },
    };
    for (const [what, times] of Object.entries(recorded)) {
      for (const machines of [1, 2, 3, 7, 20]) {
        const shares = shareOut(report(FILES), times, machines);
        assert.equal(shares.length, machines, what);
        assert.deepEqual(everyLine(shares), names(FILES), `${what}, ${machines} machines`);
      }
    }
  });

  it("gives the machines about the same number of minutes, not the same number of tests", () => {
    const minutes = shareOut(report(FILES), TIMES, 2).map(secondsOf);
    assert.equal(minutes[0]! + minutes[1]!, 320);
    assert.ok(Math.abs(minutes[0]! - minutes[1]!) <= 20, minutes.join(" and "));
  });

  it("leaves one very long file on a machine by itself, and shares the rest among the others", () => {
    const shares = shareOut(report(FILES), { ...TIMES, "long.spec.ts": { phone: 1000, laptop: 90 } }, 3);
    const alone = shares.find((share) => share.some(({ seconds }) => seconds === 1000));
    assert.equal(alone?.length, 1);
  });

  it("leaves a machine with nothing to do when there are more machines than files", () => {
    const shares = shareOut(report({ "only.spec.ts": { phone: 3 } }), {}, 3);
    assert.deepEqual(shares.map(({ length }) => length), [1, 0, 0]);
  });

  it("comes out the same on every machine, in whatever order the tests were listed, because each works it out alone", () => {
    const backwards = Object.fromEntries(Object.entries(FILES).reverse());
    for (const times of [TIMES, {}]) assert.deepEqual(shareOut(report(FILES), times, 3), shareOut(report(backwards), times, 3));
  });

  it("guesses a new set-up by the file's longest time elsewhere, and a new file carefully, by its number of tests", () => {
    const [share = []] = shareOut(report(FILES), { "long.spec.ts": { phone: 100 } }, 1);
    const seconds = (file: string, project: string) => share.find((unit) => unit.file === file && unit.project === project)?.seconds;
    assert.equal(seconds("long.spec.ts", "laptop"), 100);
    assert.equal(seconds("short.spec.ts", "tablet"), 3 * CAREFUL_SECONDS_A_TEST);
  });
});

describe("the times kept from finished runs", () => {
  const ran = (seconds: number, files = FILES) => ({ listed: report(files), machines: [report(files, { status: "expected", seconds })] });

  it("add up each file in each set-up, and take the middle ground between several runs", () => {
    assert.deepEqual(timesFrom([ran(2)])["long.spec.ts"], { laptop: 8, phone: 8 });
    assert.deepEqual(timesFrom([ran(2), ran(3)])["long.spec.ts"], { laptop: 10, phone: 10 });
  });

  it("keep a file that took next to nothing, so it is not guessed at as if it were new", () => {
    assert.ok(timesFrom([ran(0.001)])["short.spec.ts"]!.phone! > 0);
  });

  it("are written in one fixed order, so a refresh shows only what changed", () => {
    assert.deepEqual(Object.keys(timesFrom([ran(1)])), Object.keys(FILES).sort());
  });

  it("are not taken from a run that failed or lost a test, whose times would be wrong", () => {
    assert.throws(() => timesFrom([{ listed: report(FILES), machines: [] }]), /never ran/);
    assert.throws(() => timesFrom([{ listed: report(FILES), machines: [report(FILES, { status: "unexpected" })] }]), /not simply pass/);
    assert.throws(() => timesFrom([]), /run/);
  });
});

describe("the machine named on the command line", () => {
  it("is a number and how many there are", () => {
    assert.deepEqual(machineAsked(["3/12"]), { machine: 3, machines: 12 });
    assert.deepEqual(machineAsked(["1/1"]), { machine: 1, machines: 1 });
  });

  it("is refused if it is anything else, or if anything more is passed that could leave tests out", () => {
    for (const args of [[], ["3"], ["0/8"], ["9/8"], ["1/0"], ["1/2/3"], ["a/b"], ["--grep=landing"], ["1/2", "--grep=landing"]]) {
      assert.throws(() => machineAsked(args), /machine/, JSON.stringify(args));
    }
  });
});
