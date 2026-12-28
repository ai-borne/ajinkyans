# Faster checks on every pull request (results)

**Phase 20 (28 December 2026) is the present state. It comes first; the first round, of 23 and 24 December, follows it.**

## Phase 20: shared by time

By 28 December the browser tests had grown from 858 to 3,503, and a full run took 12 to 14 minutes. It now takes about 6 and a half, with no check dropped or loosened. All times are from real, green GitHub runs.

| | Before (3 runs) | 1. Shared by time, 8 machines | 2. 12 machines | 3. 14 machines, 47 tests on 4 set-ups | The same, times refreshed |
|---|---|---|---|---|---|
| **Whole run** | 11 min 46 s to 14 min 19 s | 10 min 06 s | 7 min 19 s | **6 min 10 s** | **6 min 42 s** |
| Slowest browser machine | 11 min 26 s to 13 min 40 s | 9 min 43 s | 6 min 55 s | 5 min 46 s | 6 min 16 s |
| Quickest browser machine | 4 min 35 s to 5 min 56 s | 7 min 11 s | 5 min 10 s | 4 min 22 s | 4 min 11 s |
| Core and database tests | 2 min 56 s to 4 min 26 s | 3 min 42 s | 4 min 35 s | 4 min 44 s | 3 min 39 s |
| Browser tests | 3,503 | 3,503 | 3,503 | 3,221 | 3,221 |

### What was done

1. **Shared by time.** `--shard` gives each machine the same number of tests, though one test takes a hundredth of a second and another nearly nine. Now each machine gets whole files, each in one browser and size, by the times in `apps/web/e2e/browser-test-times.json`, and runs them with Playwright's `--test-list`. Every machine lists the tests and works out the same shares by itself, so none waits for another. The times only choose the machine: every share comes from Playwright's own list, and the last job still proves that each test ran once.
2. **More machines.** GitHub's Free plan runs 20 jobs at once, and a run starts 17: 14 for the browser tests and three others. A test stops at 20. If two full runs start together, some jobs wait.
3. **Fewer repeats.** 47 tests that look only at what the server answers, what is sent or which words appear run on 4 set-ups in place of 10, each read one by one and agreed with Sunil. Files that held both kinds were split, with the tests unchanged. `lib/e2e-env.test.ts` names every file that may run on 4. All that looks at the screen, measures it, scrolls it or checks its accessibility stays on 10.

To refresh the times: `pnpm --filter web test:e2e:times <run number>`, with more than one number for an average. It refuses a run that failed or lost a test. A new file needs nothing: it gets a careful guess and runs.

### What holds it back now

- **GitHub's machines are not equally fast.** With equal shares, one took 178 seconds for its tests and another 282. A slow one is slow on every file, and which one it will be cannot be known beforehand. In the last column, 13 of the 14 machines had ended after 5 min 46 s, and the run waited for one.
- **About a minute on each machine is not tests:** the image, the packages, the build and the last job.

### What was left out, and why

- **No second full run on `main` after a merge.** It would need a new job that asks GitHub about the pull request, with a token and more permissions for the workflow, and the browser tests would have to wait for its answer on every pull request too. The last job would have to accept skipped browser tests, which it now refuses without exception. The gain is only the wait after a merge, so it did not stay small.
- **More than 14 machines.** 17 would be the limit, with nothing to spare. By the times above, 16 would save about 25 seconds more. It is the next step if the tests grow.
- **Sharing single tests, not files.** No file in one browser and size takes more than about two and a half minutes, so there is no need.

## The first round (23 and 24 December)

The checks on a pull request took about 17 minutes. After this round they took about 4 and a half, with every check kept. All times are from real GitHub runs on 23 and 24 December 2026.

## Before

One machine did everything in turn. These are the last nine runs that passed (three on `main`, six on pull requests):

| Step | Shortest | Middle | Longest |
|---|---|---|---|
| Set up pnpm, Node.js and the packages | 11 s | 16 s | 24 s |
| Audit | 0 s | 1 s | 1 s |
| Lint | 6 s | 8 s | 11 s |
| Types | 8 s | 10 s | 13 s |
| Build | 7 s | 9 s | 12 s |
| Speed budget | 9 s | 13 s | 17 s |
| `pnpm test` | 161 s | 200 s | 260 s |
| Install Chromium and WebKit | 31 s | 37 s | 179 s |
| Browser tests (858) | 550 s | 742 s | 948 s |
| **Whole run** | **13 min 42 s** | **17 min 19 s** | **21 min 43 s** |

The browser tests and `pnpm test` were about nine tenths of the time.

## After

The jobs run side by side, and a last job waits for them all.

| Job | 6 machines | 8 machines | 8, browsers kept | **8, Playwright's image (kept)** |
|---|---|---|---|---|
| Audit, lint and types | 41 s | 54 s | 51 s | **48 s** |
| Core and database tests | 151 s | 150 s | 190 s | **143 s** |
| Web build, budget and tests | 100 s | 161 s | 132 s | **123 s** |
| Browser tests, quickest machine | 200 s | 124 s | 141 s | **123 s** |
| Browser tests, slowest machine | 313 s | 261 s | 247 s | **240 s** |
| Last job | 6 s | 10 s | 7 s | **6 s** |
| **Whole run** | **5 min 33 s** | **4 min 46 s** | **4 min 30 s** | **4 min 20 s** |

Each column is one run, so a few seconds between columns mean nothing. The machines were not equally busy, because Playwright shares the tests out by number and not by time (changed in Phase 20).

The cost is machine time: about 30 minutes a run in place of 17, over 12 jobs. GitHub does not charge a public repository for it. If several runs start together, some jobs may wait for a free machine.

## A slow mirror, met and removed

One run on the way here stopped on a single machine: it spent over nine minutes fetching Ubuntu packages for the browsers, some at a few kilobytes a second, and was cancelled. The old workflow met the same mirror (its longest install was 179 seconds), but eight machines meet it more often than one.

The browser machines now start from Playwright's own image, which already holds Chromium, WebKit and every package they need. It is pinned to its exact content. After a Playwright update, change the version and digest in `ci.yml` too: `ci-checks.test.ts` fails until they match.

In that image, 16 tests that call the local server themselves were refused at first, because it was not listening on 127.0.0.1. The test servers are now started on 127.0.0.1 by name, on every machine.

## How a split cannot lose a test

- One job writes down every browser test with `playwright test --list`, unsplit. Each machine writes down what it ran.
- The last job compares the two test by test, by browser, file, line and full title (`apps/web/lib/browser-test-tally.ts`). It fails on a test that is missing, ran twice, was skipped, failed, or passed only on a retry, and prints its name.
- It also fails unless every other job ended in success. It always runs, because GitHub counts a skipped check as passed.
- It keeps the name "Lint, types, tests, and build", the check `main` already requires, so no setting changes.
- `apps/web/lib/ci-checks.test.ts` fails if a job is left out of the last one's list, if a package with tests is not run, or if any of the rules above is taken out.

## What was left out, and why

- **One build handed to every machine.** The build takes about 9 seconds. Handing it over would make every browser machine wait for another job to be set up, build and upload first, which is longer. Each machine builds for itself from the same commit and lockfile.
- **Keeping the browsers between runs.** Tried and measured: about 31 seconds a machine to get them, against 36 without. Most of that step was Ubuntu's own packages, which it could not keep. The image took its place, at 20 to 32 seconds with nothing left to install.
- **Keeping Turbo's results.** Turbo decides whether a test must run again from the files inside its own package. The core tests also read `supabase/`, and the web tests read `.github/` and `docs/`. A kept result could pass a changed migration that no test had looked at.
- **More than one browser test at a time on a machine.** The tests share one fake backend and were never shown to be safe side by side. It stays at one, with no retries.
