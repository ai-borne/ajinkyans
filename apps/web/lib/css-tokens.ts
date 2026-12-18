// Reads the custom properties declared in a CSS file, so tests can check the
// real values in app/globals.css instead of a copy of them.

export type Tokens = Record<string, string>;

export function parseTokens(css: string): Tokens {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens: Tokens = {};
  for (const match of source.matchAll(/(--[\w*-]+)\s*:\s*([^;{}]+);/g)) {
    tokens[match[1] as string] = (match[2] as string).trim();
  }
  return tokens;
}

export function resolveToken(tokens: Tokens, name: string, seen: string[] = []): string {
  if (seen.includes(name)) throw new Error(`Token loop: ${[...seen, name].join(" -> ")}`);
  const value = tokens[name];
  if (value === undefined) throw new Error(`Token ${name} is not declared`);
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? resolveToken(tokens, reference[1] as string, [...seen, name]) : value;
}
