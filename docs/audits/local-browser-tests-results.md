# Faster browser tests on one Mac (results)

**Phase 20 (28 December 2026) is the present state. The first round, of 24 December, follows it.**

## Phase 20: the same sharing as CI

`pnpm --filter web test:e2e:all` now shares the tests by time, with the same code and the same times file as CI's machines (`apps/web/lib/browser-test-share.ts`, `apps/web/e2e/browser-test-times.json`). Every run below is `caffeinate -i`, with every test run once and passed.

| Tests | Shared by | Parts | Time | First and last part to end |
|---|---|---|---|---|
| 3,503 | number (before) | 5 | 14 min 50 s | 662 s and 888 s |
| 3,503 | time | 5 | 14 min 32 s | 849 s and 871 s |
| 3,503 | time | 6 | 14 min 26 s | 834 s and 865 s |
| 3,221 | time | 5 | 12 min 31 s | 720 s and 750 s |
| **3,221** | **time, refreshed (now)** | **5** | **12 min 26 s** | 700 s and 744 s |

- **Five parts stay.** Five and six ran one straight after the other, and six seconds between them mean nothing.
- **Sharing by time saves little here.** The parts now end almost together, but each part is slower while all five are busy to the end. The Mac itself is the limit, not the sharing. Nearly all of the two minutes came from running 282 fewer tests.
- The times are GitHub's, not the Mac's. Only how they compare with one another matters, so one file serves both.

## The first round (24 December)

Every browser test on this Mac took 14 minutes 55 seconds, one at a time. `pnpm --filter web test:e2e:all` runs the same 1,448 tests in five parts side by side in under 6 minutes. Measured on 24 December 2026 on a Mac with 10 processor cores and 16 GB of memory.

## Measurements

Every run is `caffeinate -i`, Chromium and WebKit, no retries, and one test at a time within a part. The Mac did not sleep during any of them.

| Parts | Request traces | Time | Result |
|---|---|---|---|
| 1 (`test:e2e` on `main`, before) | on | 14 min 55 s | 1,448 passed |
| 4 | on | 5 min 46 s | 1,448 passed |
| 6 | on | 5 min 27 s | 1,448 passed |
| 5 | on | 5 min 42 s | 1,447 passed, 1 failed (see below) |
| 4 | off | 5 min 36 s | 1,448 passed |
| 5 | off | 4 min 51 s | 1,448 passed |
| 5 | off | 5 min 47 s | 1,448 passed |
| 5 | off | 5 min 47 s | 1,448 passed |
| 4 | off | 6 min 16 s | 1,448 passed |
| **5 (kept)** | off | **5 min 47 s** | 1,448 passed |

The same setting varies by up to a minute with how busy the Mac is. The last two rows ran one after the other, so they are the fair comparison: five parts beat four by about half a minute. Six was not measured again after the fix.

An earlier try at the first row is left out: the lid was closed, the Mac slept, and tests failed because of it. `caffeinate -i` does not prevent that.

## The one failure, and its cause

At five parts, a sign-out in `member-device-photos.spec.ts` took more than the 5 seconds a test waits. It normally takes 0.04 seconds.

- With every processor core kept busy it took 0.08 seconds, so the processor was not the cause.
- With the disk kept busy it took up to 2 seconds. That test uses a browser profile on disk, and signing out empties the browser's cache there before the page moves on.
- Cloudflare's local server was writing a trace of every request to a database on disk. It does so unless told not to, and no test reads it.

The test servers now start with `X_LOCAL_OBSERVABILITY=false`. At five parts again, the longest sign-out was 1.4 seconds, and the four runs since have all passed. No test, limit or waiting time was changed. The deployed site is not affected.

## What each part has to itself

- Its own four servers and fake backend, on ports 100 apart. Closer together, one would land on 4190, which browsers refuse to open.
- Its own local storage (`.cloudflare/e2e/part-N`), prepared packages and results folder.
- Its own port for the browser Lighthouse measures in, in place of looking for a free one, which two parts could both find.

The servers no longer open a debugging port, for the same reason. The parts read one build, which the servers do not write to.

vinext allows one development server in a folder, to tell a person that theirs is already running. That check is off for the tests' own server.

## How the split cannot lose a test

It is CI's way, with CI's code: the tests were split by Playwright's `--shard` then, and are shared by time since Phase 20. After them comes `scripts/check-browser-tests.ts`, which compares what ran with the unsplit list, test by test. The run also fails if any part fails. It passes `--forbid-only`, because a stray `test.only` would shrink the list and the run alike. The command takes only a number of parts, so no filter can leave a test out.
