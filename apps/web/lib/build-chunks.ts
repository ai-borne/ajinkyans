import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Reads the files vinext writes when it builds the app, to answer "which scripts does this page load?" without
// starting a server (a server needs Cloudflare sign-in and every secret, which the checks do not have). A page loads
// the browser entry, the vinext runtime pieces, the chunk of each client component on the page, and everything those
// import at start-up. Code behind import("...") loads later and is not counted.

type ManifestEntry = { file: string; imports?: string[]; dynamicImports?: string[] };

export type Build = {
  dir: string;
  chunkOf: (source: string) => string;
  // The chunks every page starts with, whatever it shows.
  startup: Set<string>;
  entries: Map<string, ManifestEntry>;
  files: Map<string, ManifestEntry>;
};

const readJson = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;

export function openBuild(dir: string): Build {
  const entries = new Map(Object.entries(readJson<Record<string, ManifestEntry>>(join(dir, ".vite/manifest.json"))));
  const files = new Map([...entries.values()].map((entry) => [entry.file, entry]));
  const sources = readJson<Record<string, string>>(join(dir, ".vite/vinext-client-reference-sources.json"));
  const entry = readJson<{ appBrowserEntry: string; appBrowserRuntime: string; appRouteManifest: string }>(join(dir, "vinext-client-entry-manifest.json"));
  const build: Build = {
    dir,
    entries,
    files,
    startup: new Set(),
    chunkOf(source) {
      const chunk = sources[source];
      if (!chunk) throw new Error(`${source} is not a client component in this build`);
      return chunk;
    },
  };
  // vinext's own client pieces (the layout context) load on every page, next to the entry and the route manifest.
  const shims = Object.entries(sources).filter(([source]) => source.includes("node_modules/")).map(([, chunk]) => chunk);
  build.startup = chunksLoaded(build, [entry.appBrowserEntry, entry.appBrowserRuntime, entry.appRouteManifest, ...shims]);
  return build;
}

export function chunksLoaded(build: Build, chunks: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...chunks];
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const key of build.files.get(file)?.imports ?? []) {
      const next = build.entries.get(key);
      if (next) stack.push(next.file);
    }
  }
  return seen;
}

export function lazyChunks(build: Build, chunk: string): Set<string> {
  const lazy = new Set<string>();
  for (const file of chunksLoaded(build, [chunk])) {
    for (const key of build.files.get(file)?.dynamicImports ?? []) {
      const next = build.entries.get(key);
      if (next) lazy.add(next.file);
    }
  }
  return lazy;
}

export const chunkText = (build: Build, chunk: string) => readFileSync(join(build.dir, chunk), "utf8");

export function containing(build: Build, marker: string): string[] {
  return readdirSync(join(build.dir, "_next/static/chunks"))
    .map((name) => `_next/static/chunks/${name}`)
    .filter((chunk) => chunkText(build, chunk).includes(marker))
    .sort();
}

export const totalBytes = (build: Build, chunks: Iterable<string>) => [...chunks].reduce((sum, chunk) => sum + chunkText(build, chunk).length, 0);
