# Guidelines for every sprint

1. TDD approach. Tests are unit tests and integration tests: write the failing test first, then the code.
2. MVVM and SOLID. SOLID applies alongside MVVM, SSOT and DRY, not instead of them.
3. SSOT.
4. DRY.
5. No file may exceed 300 lines of code, unless required by "Single Responsibility Principle (SRP)". A file kept over 300 lines must open with a comment, within its first 10 lines, that says why SRP stops it being split (for example `/* eslint-disable max-lines -- SRP: ... */`). `pnpm lint` and `pnpm test` both fail without it.
6. Never hardcode strings or colors.
7. Cybersecurity: The codebase must remain 100% secure. Actively prevent and check for security vulnerabilities in every addition or update.
8. Summary containing: what tech debt was incurred during the phase; the exact steps you took to immediately and fully resolve it (no skipping or delaying tech debt); confirmation that the build succeeds and all tests pass. Only after resolving all debt and verifying tests will we move to the next phase.
9. Each new sprint starts in a fresh agent session to prevent context drift. Never reuse one session across sprints.
10. Mobile portability and scale. In Sunil's words: "this web app will eventually get converted in android/ iOS app. So any development, code logic etc is required to be done, keeping in mind portability to mobile apps & scalable nature for increased users, in mind." In this codebase that means:
    - Business rules, schemas and queries live in `packages/core`; screens stay presentational and view-models talk to `/api/v1`, so a mobile app can reuse both.
    - Browser-only APIs (share, clipboard, file pickers, service worker, `window`) sit behind one small interface in `lib` with a web version and a fallback, as `lib/native-share.ts` does, never called straight from a screen.
    - Touch first: large touch targets, no hover-only actions, safe areas, and every screen works at phone width.
    - Sign-in and links go through `/auth/callback` and real URLs, with no popups or third-party cookies, so deep links can open them in an app.
    - Every list query is paginated (a cursor and a capped limit), and each filter or sort it uses has an index in the same migration.
    - No request does work that grows with the total number of members or photographs: no whole-table scans or counts per request; cache, precompute or work in bounded rounds within the Workers limits.

MVVM in this React app means logic lives in hooks or view-model modules, and components stay presentational.

# Working rules

Where a rule below clashes with guidelines 1-10, the guidelines win.

## Before writing

- **Rule 1, think before coding.** State assumptions explicitly. If uncertain, ask rather than guess. Present multiple interpretations when ambiguity exists. Push back when a simpler approach exists. Stop when confused and name what is unclear.
- **Rule 4, goal-driven execution.** Define success criteria and loop until verified. Don't just follow steps: define success and iterate. Strong success criteria let you loop independently.
- **Rule 8, read before you write.** Before adding code, read exports, immediate callers and shared utilities. "Looks orthogonal" is dangerous. If unsure why code is structured a way, ask.

## While writing

- **Rule 2, simplicity first.** Minimum code that solves the problem, nothing speculative. No features beyond what was asked and no abstractions for single-use code. Test: would a senior engineer call this overcomplicated? If yes, simplify.
- **Rule 3, surgical changes.** Touch only what you must and clean up only your own mess. Don't "improve" adjacent code, comments or formatting. Don't refactor what isn't broken. Match existing style.
- **Rule 7, surface conflicts, don't average them.** If two patterns contradict, pick one (the more recent or better tested), explain why and flag the other for cleanup. Don't blend them.
- **Rule 11, match the codebase's conventions, even if you disagree.** Conformance over taste. If you think a convention is harmful, say so. Don't fork silently.
- **Rule 9, tests verify intent.** Tests must encode why behaviour matters, not just what it does. A test that can't fail when business logic changes is wrong.

## While running a task

- **Rule 5, use the model only for judgment calls.** Use it for classification, drafting, summarization and extraction, not for routing, retries or deterministic transforms. If code can answer, code answers.
- **Rule 10, checkpoint after every significant step.** Summarize what was done, what is verified and what is left. Don't continue from a state you can't describe back. If you lose track, stop and restate.
- **Rule 12, fail loud.** "Completed" is wrong if anything was skipped silently. "Tests pass" is wrong if any were skipped. Default to surfacing uncertainty, not hiding it.

# The gate

A sprint ends only when both parts pass, with nothing failed or skipped.

1. **Locally, before pushing:** `pnpm lint`, `pnpm typecheck`, `pnpm --filter web build`, `pnpm --filter web test:budget`, `pnpm test --force`, `pnpm audit --audit-level=moderate`, and the browser tests the change touches (`pnpm --filter web test:e2e <file> --project=<name>`). `--force` matters: without it Turbo can replay an old pass when only files outside a package changed, such as a migration.
2. **On the pull request:** CI green. It runs all of the above again and every browser test, on several machines.

When a change touches how the browser tests themselves run (`playwright.config.ts`, the servers or fake backend in `e2e/`, `e2e/member-projects.ts`, `lib/e2e-env.ts`, how they are shared out in `lib/browser-test-*.ts`), run all of them locally too, with `pnpm --filter web test:e2e:all`. If you cannot tell which browser tests a change touches, run them all. Never skip, retry or loosen a test to get through.

The browser tests are shared between the machines by recorded times. A new test file needs nothing: it gets a careful guess. A file may run on fewer sizes only when nothing in it can depend on the size, with Sunil's say-so (`TYPICAL_SIZES_ONLY` in `e2e/member-projects.ts`).

# Permissions

- `.claude/settings.json` pre-approves only the pnpm checks and ordinary feature-branch git. It denies deploys, `rm -rf`, force pushes, pushes to `main`, merges, secret files (`~/.pgpass` too), `gh secret`, and `cf`'s deploy, delete and secret commands. It asks Sunil before `psql` and the rest of `cf`. Write these commands out plainly, never through a variable, a script or `sh -c`, so that the rules see them. Widen it only with Sunil's say-so.
