// Reads the custom properties declared in a CSS file, so tests can check the
// real values in app/globals.css instead of a copy of them.

export type Tokens = Record<string, string>;

// The two looks of the app. A role that changes with the look is written once, as light-dark(light side, dark side).
export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function parseTokens(css: string): Tokens {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens: Tokens = {};
  for (const match of source.matchAll(/(--[\w*-]+)\s*:\s*([^;{}]+);/g)) {
    tokens[match[1] as string] = (match[2] as string).trim();
  }
  return tokens;
}

// "light-dark(a, b)" gives [a, b]; anything else gives null. A side may be a var() or a literal, so split on the
// top-level comma only.
function themeSides(value: string): [string, string] | null {
  const inner = /^light-dark\(([\s\S]*)\)$/.exec(value)?.[1];
  if (inner === undefined) return null;
  const sides: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] === "(") depth += 1;
    else if (inner[i] === ")") depth -= 1;
    else if (inner[i] === "," && depth === 0) {
      sides.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  sides.push(inner.slice(start).trim());
  if (sides.length !== 2) throw new Error(`A light and dark pair needs two sides, got ${sides.length}: ${value}`);
  return sides as [string, string];
}

export function resolveToken(tokens: Tokens, name: string, theme: Theme = "light", seen: string[] = []): string {
  if (seen.includes(name)) throw new Error(`Token loop: ${[...seen, name].join(" -> ")}`);
  const raw = tokens[name];
  if (raw === undefined) throw new Error(`Token ${name} is not declared`);
  const sides = themeSides(raw);
  const value = sides ? sides[theme === "light" ? 0 : 1] : raw;
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? resolveToken(tokens, reference[1] as string, theme, [...seen, name]) : value;
}

// True when a token comes out differently in the two themes, however many var() steps lie between.
export function isThemed(tokens: Tokens, name: string): boolean {
  return resolveToken(tokens, name, "light") !== resolveToken(tokens, name, "dark");
}
