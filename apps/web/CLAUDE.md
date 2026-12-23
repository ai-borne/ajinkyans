# How tests are laid out

- `*.test.tsx` files run on Vitest with jsdom, Testing Library and vitest-axe through `pnpm --filter web test:screens`. `vitest.config.ts` picks them up from `app`, `components`, `screen-test` and `view-models`, so there are two kinds:
  - Screen tests live next to the component. A screen test checks that the words come from `content/copy.ts`, drives the screen with `user-event`, and runs the `axe` helper from `screen-test/axe.ts`.
  - Hook tests live in `view-models` and render the hook with `renderHook`. They check behaviour, not words on a screen, so they do not use `axe`.
- Screen-test tools are dev dependencies only.
