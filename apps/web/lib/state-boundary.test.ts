import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { staticImports } from "./import-graph.ts";
import { appSourceFiles } from "./source-files.ts";

// What is kept on a device is kept differently by a browser and by a phone's own app. So screens and view-models know only the
// interfaces (lib/device-photos.ts, lib/upload-store.ts, lib/photo-layout-store.ts), never the service worker, the browser's storage or the cookie behind them.
// The same goes for the phone's line and its clock (lib/connection.ts, lib/timers.ts).
// docs/architecture/state.md says who owns each piece of state.

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const shipped = appSourceFiles(root).map((path) => relative(root, path));
const screens = shipped.filter((path) => !path.startsWith("lib/"));

/** The website's own versions, and the one file that may choose each: its interface. */
const WEB_VERSIONS: Record<string, readonly string[]> = {
  "lib/device-photos-web": ["lib/device-photos.ts"],
  "lib/device-photo-stores": ["lib/device-photos-web.ts", "lib/clear-device-photos.ts"],
  "lib/upload-store-web": ["lib/upload-store.ts"],
  "lib/unsent-records": ["lib/upload-store-web.ts"],
  "lib/unsent-database": ["lib/upload-store-web.ts", "lib/unsent-records.ts", "lib/clear-unsent-photos.ts"],
  "lib/photo-layout-cookie": ["lib/photo-layout-server.ts", "lib/photo-layout-store.ts"],
  // The server draws the first screen, so the two layouts that hold photographs read the choice there. A packaged app has no server.
  "lib/connection-web": ["lib/connection.ts"],
  "lib/timers-web": ["lib/timers.ts"],
  "lib/diagnostics-web": ["lib/diagnostics.ts"],
  "lib/diagnostics-sentry": ["lib/diagnostics-web.ts"],
  "lib/leave-guard-web": ["lib/leave-guard.ts"],
  "lib/photo-source-web": ["lib/photo-source.ts"],
  "lib/human-check-web": ["lib/human-check.ts"],
  "lib/photo-layout-server": ["app/(member)/layout.tsx", "app/shared/layout.tsx"],
};
const importsOf = (path: string) => [...staticImports(read(path)), ...[...read(path).matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)].map(([, name]) => name!)];
const names = (specifier: string, module: string) => specifier === `@/${module}` || specifier.endsWith(`/${module.slice("lib/".length)}`);

const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
const BROWSER_STORAGE = /\bserviceWorker\b|\bdocument\.cookie\b|\bwindow\.caches\b|\bcaches\.(?:open|match|keys|delete|has)\b|\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/;
const LINE = /\bonLine\b|\bnavigator\.connection\b|addEventListener\(\s*["'](?:online|offline)["']|\beffectiveType\b/;
const reaches = (source: string) => BROWSER_STORAGE.test(code(source));

describe("what is kept on the device", () => {
  for (const [module, allowed] of Object.entries(WEB_VERSIONS)) {
    it(`reaches ${module} only through ${allowed.join(" and ")}`, () => {
      assert.ok(existsSync(join(root, `${module}.ts`)), module);
      assert.deepEqual(shipped.filter((path) => importsOf(path).some((name) => names(name, module))).sort(), [...allowed].sort());
    });
  }

  it("is never reached by a screen or a view-model itself", () => {
    assert.deepEqual(screens.filter((path) => reaches(read(path))), []);
  });

  it("nor is the phone's line, by anything but its own file", () => {
    assert.deepEqual(shipped.filter((path) => LINE.test(code(read(path)))), ["lib/connection-web.ts"]);
    for (const line of ["if (navigator.onLine) go();", "navigator.connection?.saveData", 'window.addEventListener("offline", stop);', 'addEventListener("online", go);'])
      assert.ok(LINE.test(line), line);
  });

  it("the check sees each way there is of reaching it", () => {
    assert.ok(screens.length > 100);
    for (const line of [
      'navigator.serviceWorker.register("/sw.js");',
      'if ("serviceWorker" in navigator) go();',
      "const all = document.cookie;",
      "await window.caches.keys();",
      "await caches.open(name);",
      'localStorage.getItem("x");',
      "window.sessionStorage.clear();",
      "indexedDB.open(name);",
    ]) assert.equal(reaches(line), true, line);
    assert.equal(reaches("// The service worker keeps it, not localStorage."), false);
    assert.ok(names("@/lib/photo-layout-cookie", "lib/photo-layout-cookie"));
    assert.ok(names("./photo-layout-cookie", "lib/photo-layout-cookie"));
    assert.equal(names("@/lib/photo-layout", "lib/photo-layout-cookie"), false);
  });
});

describe("the interfaces themselves", () => {
  it("name nothing of the browser, so an app can put its own version behind them", () => {
    for (const path of ["lib/device-photos.ts", "lib/photo-layout.ts", "lib/photo-layout-store.ts", "lib/connection.ts", "lib/timers.ts", "lib/diagnostics.ts", "lib/photo-source.ts", "lib/upload-recovery.ts", "lib/upload-status.ts", "lib/upload-store.ts", "lib/unsent-count.ts", "lib/clear-device.ts"]) {
      assert.doesNotMatch(code(read(path)), /\bsetTimeout\b|\bindexedDB\b|\bLockManager\b|\bnavigator\b|\bwindow\b|\bdocument\b|\bCache(?:Storage)?\b|\bcookie\b(?!")/i, path);
    }
  });

  it("are written down, with every other piece of state, in docs/architecture/state.md", () => {
    const page = read("../../docs/architecture/state.md");
    for (const name of [
      "packages/core/src/queries.ts",
      "lib/query-client.ts",
      "lib/device-photos.ts",
      "lib/device-photos-web.ts",
      "lib/photo-layout-store.ts",
      "lib/photo-layout-cookie.ts",
      "lib/theme.ts",
      "view-models/use-viewer.ts",
      "view-models/use-lightbox.ts",
      "view-models/use-upload-queue.ts",
      "view-models/early-copies.ts",
      "lib/upload-store.ts",
      "lib/upload-store-web.ts",
      "lib/clear-unsent-photos.ts",
      "lib/clear-device.ts",
      "lib/page-top.ts",
      "lib/bar-scroll.ts",
      "lib/photo-screen.ts",
      "view-models/use-top-bar.ts",
      "view-models/use-photo-tools.ts",
      "view-models/use-upload-host.ts",
      "lib/upload-status.ts",
      "lib/upload-recovery.ts",
      "lib/connection.ts",
      "lib/connection-web.ts",
      "lib/timers.ts",
      "lib/timers-web.ts",
      "lib/diagnostics.ts",
      "lib/diagnostics-web.ts",
      "lib/native-share.ts",
      "lib/photo-source.ts",
      "lib/photo-source-web.ts",
      "lib/privacy-note.ts",
      "screen-test/device-photos-contract.ts",
      "screen-test/upload-store-contract.ts",
      "screen-test/photo-layout-contract.ts",
      "screen-test/connection-contract.ts",
      "screen-test/timers-contract.ts",
      "screen-test/diagnostics-contract.ts",
    ]) assert.ok(page.includes(name), `${name} is not in the page`);
  });
});
