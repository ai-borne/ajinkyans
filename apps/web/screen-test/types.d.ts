import "@testing-library/jest-dom/vitest";
import type { AxeMatchers } from "vitest-axe/matchers";

// vitest-axe 0.1.0 still types its matcher on the old global `Vi` namespace,
// which Vitest 5 no longer reads. Declare it on the modules Vitest 5 uses.
declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Assertion extends AxeMatchers {}
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AsymmetricMatchersContaining extends AxeMatchers {}
}
