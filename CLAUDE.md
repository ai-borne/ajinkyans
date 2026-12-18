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

MVVM in this React app means logic lives in hooks or view-model modules, and components stay presentational.

# How tests are laid out

- `*.test.ts` files (content, lib, view-models) run on `node:test` through `pnpm --filter web test:unit`.
- `*.test.tsx` files run on Vitest with jsdom, Testing Library and vitest-axe through `pnpm --filter web test:screens`. `vitest.config.ts` picks them up from `app`, `components`, `screen-test` and `view-models`, so there are two kinds:
  - Screen tests live next to the component. A screen test checks that the words come from `content/copy.ts`, drives the screen with `user-event`, and runs the `axe` helper from `screen-test/axe.ts`.
  - Hook tests live in `view-models` and render the hook with `renderHook`. They check behaviour, not words on a screen, so they do not use `axe`.
- `pnpm test` runs both, and CI runs `pnpm test`.
- Screen-test tools are dev dependencies only.
- `.claude/settings.json` pre-approves only the pnpm checks and ordinary feature-branch git. It denies deploys, `rm -rf`, force pushes, pushes to `main`, merges and secret files. Widen it only with Sunil's say-so.
