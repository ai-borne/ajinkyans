import type { Tokens } from "./css-tokens.ts";

// The rules that keep colour in one place: app/globals.css. A page, component, helper, script or browser test asks for a
// role (bg-surface, text-heading ...) and never names a colour itself. Whether a role is light or dark is decided there
// too, so nothing outside it may pick a side with a dark: or light: variant.

// Tailwind ships its own palette, which this app does not use either.
const TAILWIND_PALETTE = ["slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose", "black", "white"];

// The raw palette is every colour in globals.css whose value is a literal (a hex), as opposed to a role that points at one.
// Its names come from the file, so adding a palette colour there needs no change here.
export function paletteStems(tokens: Tokens): Set<string> {
  return new Set([
    ...Object.entries(tokens)
      .filter(([name, value]) => name.startsWith("--color-") && /^#[0-9a-f]{3,8}$/i.test(value))
      .map(([name]) => name.slice("--color-".length).replace(/-\d+$/, "")),
    ...TAILWIND_PALETTE,
  ]);
}

const UTILITIES = "bg|text|border|ring|ring-offset|placeholder|outline|fill|stroke|divide|from|via|to|shadow|accent|caret|decoration";

// A utility that names a raw palette colour: a utility, a dash, a palette name, then maybe a shade, an opacity or a variant before it.
export function rawPaletteClass(tokens: Tokens): RegExp {
  return new RegExp(`(?<![\\w-])(?:${UTILITIES})-(?:${[...paletteStems(tokens)].join("|")})(?:-\\d+)?(?:/\\d+)?(?![\\w-])`);
}

// #rgb, #rgba, #rrggbb, #rrggbbaa; and the colour functions. A bare color( or color-mix( only counts when it is given a colour space.
const COLOUR_LITERAL = new RegExp(
  [
    "(?<![\\w&/])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\\b",
    "(?<![\\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|light-dark)\\(",
    "(?<![\\w-])color\\(\\s*(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|xyz-d50|xyz-d65|from)\\b",
    "(?<![\\w-])color-mix\\(\\s*in\\b",
  ].join("|"),
);

// A colour name handed to a style property or an svg paint attribute: color: "red", fill="black".
const COLOUR_NAME = /\b(?:color|background(?:Color)?|border(?:Top|Right|Bottom|Left)?Color|outlineColor|caretColor|accentColor|fill|stroke|stopColor|floodColor)\s*[:=]\s*\{?\s*(["'`])(?!(?:currentColor|none|transparent|inherit|initial|unset)\1)[A-Za-z]+\1/;

// dark:bg-surface, md:dark:text-text, light:... A role already changes with the theme, so a component never needs one.
const THEME_VARIANT = /(?<![\w-])(?:dark|light):[a-z[!-]/;

// The guard reads code, not the sentences beside it: a whole-line comment, or the comment after code (a space, then //).
const withoutComment = (line: string): string => (/^\s*(?:\/\/|\/?\*)/.test(line) ? "" : line.replace(/\s\/\/.*$/, ""));

export type ColourHit = { line: number; rule: "colour literal" | "colour name" | "raw palette class" | "theme variant" };

export function findHardcodedColours(source: string, tokens: Tokens): ColourHit[] {
  const palette = rawPaletteClass(tokens);
  const checks: Array<[ColourHit["rule"], RegExp]> = [
    ["colour literal", COLOUR_LITERAL],
    ["colour name", COLOUR_NAME],
    ["raw palette class", palette],
    ["theme variant", THEME_VARIANT],
  ];
  return source.split("\n").flatMap((raw, index) => {
    const text = withoutComment(raw);
    return checks.filter(([, pattern]) => pattern.test(text)).map(([rule]) => ({ line: index + 1, rule }));
  });
}
