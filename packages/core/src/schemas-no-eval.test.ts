import { expect, it, vi } from "vitest";

// The content policy (apps/web/lib/content-policy.ts) never allows a page to turn text into code, and the browser reports
// even a harmless try. Its own file, because the validation library tries only once in each run.
it("checks a form without ever trying to turn text into code", async () => {
  const made = vi.fn();
  const RealFunction = globalThis.Function;
  vi.stubGlobal(
    "Function",
    new Proxy(RealFunction, {
      construct(target, args) {
        made(...args);
        return Reflect.construct(target, args) as object;
      },
    }),
  );
  try {
    const { sharedCursorSchema } = await import("./schemas");
    expect(sharedCursorSchema.safeParse({ createdAt: null, id: null }).success).toBe(true);
    expect(sharedCursorSchema.safeParse({ createdAt: 5 }).success).toBe(false);
    expect(made).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
