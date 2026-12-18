import { readdirSync } from "node:fs";
import { join } from "node:path";

// The folders that hold the web app's own code. The boundary tests scan these, so the list lives here once.
const appFolders = ["app", "components", "lib", "view-models"];

const isCode = (name: string) => name.endsWith(".ts") || name.endsWith(".tsx");
const isTest = (name: string) => /\.test\.tsx?$/.test(name);

function codeUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? codeUnder(join(dir, entry.name)) : isCode(entry.name) ? [join(dir, entry.name)] : [],
  );
}

// Every non-test .ts and .tsx file the web app ships, given the web app's own folder.
export function appSourceFiles(webRoot: string): string[] {
  return appFolders.flatMap((folder) => codeUnder(join(webRoot, folder))).filter((path) => !isTest(path));
}
