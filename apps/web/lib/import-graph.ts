import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// Works out which code a page sends to the browser, from the source files themselves. A server file's imports stay on
// the server; a file that starts with "use client" is where the browser's code begins, and everything that file loads
// at start-up goes to the browser with it. Code loaded later with import("...") is not counted: it is a separate
// download that only happens when the page asks for it. Used by the tests that keep member-only code off public pages.

const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const IMPORT_LINE = /^[ \t]*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s*)?["']([^"']+)["']/gm;

export function staticImports(source: string): string[] {
  const code = source.replace(BLOCK_COMMENT, "");
  return [...code.matchAll(IMPORT_LINE)].map((match) => match[1] as string);
}

export function packageName(specifier: string): string | null {
  if (specifier.startsWith(".") || specifier.startsWith("@/")) return null;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] as string);
}

function startsAsClient(source: string): boolean {
  return /^\s*["']use client["']/.test(source.replace(BLOCK_COMMENT, "").replace(/^(\s*\/\/.*\n)+/, ""));
}

const SUFFIXES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolveLocal(specifier: string, from: string, root: string): string | null {
  const base = specifier.startsWith("@/") ? join(root, specifier.slice(2)) : resolve(dirname(from), specifier);
  for (const suffix of SUFFIXES) {
    const candidate = base + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

export type ClientCode = {
  files: Set<string>;
  packages: Set<string>;
  // Which files (relative to the root) bring each package in.
  importers: Map<string, string[]>;
};

export function clientCode(entries: string[], root: string): ClientCode {
  const seen = new Set<string>();
  const starts: string[] = [];
  const walkServer = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    if (startsAsClient(source)) {
      starts.push(file);
      return;
    }
    for (const specifier of staticImports(source)) {
      const next = specifier.startsWith(".") || specifier.startsWith("@/") ? resolveLocal(specifier, file, root) : null;
      if (next) walkServer(next);
    }
  };
  for (const entry of entries) walkServer(entry);

  const result: ClientCode = { files: new Set(), packages: new Set(), importers: new Map() };
  const walkClient = (file: string) => {
    const name = relative(root, file);
    if (result.files.has(name)) return;
    result.files.add(name);
    for (const specifier of staticImports(readFileSync(file, "utf8"))) {
      const pkg = packageName(specifier);
      if (pkg) {
        result.packages.add(pkg);
        result.importers.set(pkg, [...(result.importers.get(pkg) ?? []), name]);
        continue;
      }
      const next = resolveLocal(specifier, file, root);
      if (next) walkClient(next);
    }
  };
  for (const start of starts) walkClient(start);
  return result;
}
