import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { settle } from "../screen-test/fake-line.ts";
import { deviceDiagnostics, type DiagnosticReport } from "./diagnostics.ts";
import { webDiagnostics } from "./diagnostics-web.ts";

function world(load?: () => Promise<never>) {
  const page = new EventTarget();
  const written: unknown[][] = [];
  const log = { error: (...words: unknown[]) => void written.push(words) };
  const sent: { report: DiagnosticReport; release?: string; crumbs: string[] }[] = [];
  let loads = 0;
  const diagnostics = webDiagnostics({
    page,
    log,
    release: "58df1bf",
    load: load ?? (async () => {
      loads += 1;
      return { send: (report, { release, crumbs }) => void sent.push({ report, release, crumbs: crumbs.map(({ category }) => category) }) };
    }),
  });
  const happens = (name: string, facts: object) => page.dispatchEvent(Object.assign(new Event(name), facts));
  return { diagnostics, sent, happens, log, written, loads: () => loads };
}

describe("the browser's diagnostics", () => {
  it("download Sentry's code only once something has broken, so nobody else pays for it", async () => {
    const { diagnostics, happens, loads } = world();
    diagnostics.watch();
    diagnostics.crumb("uploadStarted");
    await settle();
    assert.equal(loads(), 0);
    happens("error", { error: new TypeError("Load failed") });
    await settle();
    assert.equal(loads(), 1);
  });

  it("report an error that nobody caught, and a promise that failed with nobody listening", async () => {
    const { diagnostics, happens, sent } = world();
    const broke = new TypeError("Load failed");
    happens("error", { error: broke });
    diagnostics.watch();
    happens("error", { error: broke });
    happens("unhandledrejection", { reason: "words" });
    await settle();
    assert.deepEqual(sent.map(({ report }) => report), [{ area: "screen", error: broke }, { area: "promise", error: "words" }]);
  });

  // The framework catches what breaks in a screen, shows its own page for it, and tells only the console.
  it("report a screen that broke and was caught by the framework, which still reaches the console", async () => {
    const { diagnostics, log, written, sent } = world();
    diagnostics.watch();
    const broke = new TypeError("Load failed");
    log.error(broke);
    log.error("The above error occurred in a React component:");
    await settle();
    assert.deepEqual(sent.map(({ report }) => report), [{ area: "screen", error: broke }]);
    assert.deepEqual(written, [[broke], ["The above error occurred in a React component:"]]);
  });

  it("leave out an error the browser tells nothing about, which is another site's or a layout warning", async () => {
    const { diagnostics, happens, sent } = world();
    diagnostics.watch();
    happens("error", { error: null, message: "Script error." });
    happens("error", { error: undefined, message: "ResizeObserver loop completed with undelivered notifications." });
    await settle();
    assert.deepEqual(sent, []);
  });

  it("say which version of the app it was, and what the member had just done", async () => {
    const { diagnostics, sent } = world();
    diagnostics.crumb("uploadStarted");
    diagnostics.crumb("uploadWaiting");
    diagnostics.report({ area: "upload" });
    diagnostics.setRelease("1.2.0");
    diagnostics.crumb("tagsSent");
    diagnostics.report({ area: "tags" });
    await settle();
    assert.deepEqual(sent.map(({ release, crumbs }) => ({ release, crumbs })), [
      { release: "58df1bf", crumbs: ["uploadStarted", "uploadWaiting"] },
      { release: "1.2.0", crumbs: ["uploadStarted", "uploadWaiting", "tagsSent"] },
    ]);
  });

  it("stay quiet when Sentry's code cannot be fetched, which would otherwise be one more failure to report", async () => {
    const failures: unknown[] = [];
    const note = (reason: unknown) => void failures.push(reason);
    process.on("unhandledRejection", note);
    const { diagnostics } = world(() => Promise.reject(new TypeError("Load failed")));
    diagnostics.report({ area: "screen" });
    await settle();
    process.off("unhandledRejection", note);
    assert.deepEqual(failures, []);
  });

  it("do nothing at all where there is no page, as on the server and in these tests", () => {
    deviceDiagnostics().watch();
    deviceDiagnostics().report({ area: "screen", error: new Error("words") });
  });
});
