# Faster checks on every pull request (results)

The checks on a pull request took about 17 minutes. They now take about 4 and a half, with every check kept. All times are from real GitHub runs on 23 and 24 December 2026.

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

| Job | 6 machines | 8 machines | 8, browsers kept | **8, Playwright's image (now)** |
|---|---|---|---|---|
| Audit, lint and types | 41 s | 54 s | 51 s | **48 s** |
| Core and database tests | 151 s | 150 s | 190 s | **143 s** |
| Web build, budget and tests | 100 s | 161 s | 132 s | **123 s** |
| Browser tests, quickest machine | 200 s | 124 s | 141 s | **123 s** |
| Browser tests, slowest machine | 313 s | 261 s | 247 s | **240 s** |
| Last job | 6 s | 10 s | 7 s | **6 s** |
| **Whole run** | **5 min 33 s** | **4 min 46 s** | **4 min 30 s** | **4 min 20 s** |

Each column is one run, so a few seconds between columns mean nothing. The machines are not equally busy, because Playwright shares the tests out by number and not by time.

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
