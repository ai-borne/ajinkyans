import { readdirSync } from "node:fs";
import { join } from "node:path";

// The folders that hold the web app's own code. The boundary tests scan these, so the list lives here once.
const appFolders = ["app", "components", "lib", "view-models"];

// Folders a walk never enters: dependencies and build output.
const skippedFolders = new Set(["node_modules", ".next", ".vinext", ".cloudflare", "dist", ".turbo"]);

const isCode = (name: string) => name.endsWith(".ts") || name.endsWith(".tsx");

export const isTestFile = (name: string) => /\.test\.tsx?$/.test(name);

// Every file under a folder, at any depth, whose name passes the filter (all of them by default). This is the one
// folder walk the tests share, so what is skipped is decided here and nowhere else.
export function filesUnder(dir: string, keep: (name: string) => boolean = () => true): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      if (entry.isDirectory()) return skippedFolders.has(entry.name) ? [] : filesUnder(join(dir, entry.name), keep);
      return keep(entry.name) ? [join(dir, entry.name)] : [];
    });
}

// Every non-test .ts and .tsx file the web app ships, given the web app's own folder.
export function appSourceFiles(webRoot: string): string[] {
  return appFolders.flatMap((folder) => filesUnder(join(webRoot, folder), (name) => isCode(name) && !isTestFile(name)));
}

// Everything above plus the scripts and browser tests, which are code the app's own folders do not hold. This is what
// the colour guard reads (lib/colour-guard.test.ts), so a colour cannot hide in a script.
export function guardedSourceFiles(webRoot: string): string[] {
  return [
    ...appSourceFiles(webRoot),
    ...["scripts", "e2e"].flatMap((folder) => filesUnder(join(webRoot, folder), (name) => isCode(name) && !isTestFile(name))),
  ];
}
