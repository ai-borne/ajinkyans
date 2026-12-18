// Dependency specs must be versions or ranges, never registry dist-tags such as
// "beta" or "latest". A tag moves (or disappears) on the registry, so the same
// package.json stops meaning the same build, and `pnpm add` breaks when the tag goes.
const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;

const TAG = /^[a-z][a-z0-9._-]*$/i;

const NPM_ALIAS = "npm:";

function tagOf(spec: string): string {
  if (!spec.startsWith(NPM_ALIAS)) return spec;
  const at = spec.lastIndexOf("@");
  return at > NPM_ALIAS.length ? spec.slice(at + 1) : "";
}

export function isDistTagSpec(spec: string): boolean {
  return TAG.test(tagOf(spec.trim()));
}

function isStringMap(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function flagged(label: string, map: unknown): string[] {
  if (!isStringMap(map)) return [];
  return Object.entries(map)
    .filter(([, spec]) => typeof spec === "string" && isDistTagSpec(spec))
    .map(([name, spec]) => `${label}: ${name}@${spec}`);
}

export function findDistTagSpecs(manifest: Record<string, unknown>): string[] {
  const pnpm = isStringMap(manifest.pnpm) ? (manifest.pnpm as Record<string, unknown>) : {};
  return [
    ...SECTIONS.flatMap((section) => flagged(section, manifest[section])),
    ...flagged("pnpm.overrides", pnpm.overrides),
  ];
}
