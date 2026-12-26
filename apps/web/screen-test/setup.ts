import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, expect, vi } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";
import { told } from "./fake-diagnostics";

// No test can send a report to Sentry.
vi.mock("@/lib/diagnostics-web", () => ({ browserDiagnostics: () => told.diagnostics }));

expect.extend(axeMatchers);

// jsdom draws nothing, so it has nowhere to scroll to and leaves this out. The server's own tests have no page at all.
if (typeof Element !== "undefined") Element.prototype.scrollIntoView ??= () => undefined;

afterEach(() => {
  cleanup();
  told.forget();
});
