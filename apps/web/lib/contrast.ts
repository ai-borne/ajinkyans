// WCAG 2.x colour contrast. Used by the design-token tests; no screen imports it.

export type Rgb = readonly [number, number, number];

export function parseHex(color: string): Rgb {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) throw new Error(`Not a hex colour: "${color}"`);
  const digits = match[1] ?? "";
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join("") : digits;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb;
}

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string): number {
  const [r, g, b] = parseHex(color);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

// The colour a translucent foreground produces over a solid background.
export function blend(foreground: string, background: string, opacity: number): string {
  if (!(opacity >= 0 && opacity <= 1)) throw new Error(`Opacity must be from 0 to 1, got ${opacity}`);
  const fg = parseHex(foreground);
  const bg = parseHex(background);
  const hex = fg.map((value, i) => Math.round(value * opacity + (bg[i] ?? 0) * (1 - opacity)).toString(16).padStart(2, "0"));
  return `#${hex.join("")}`;
}

// The CSS text a browser reports for a colour, as getComputedStyle gives it: "rgb(251, 247, 240)".
export function toRgbText(color: string): string {
  return `rgb(${parseHex(color).join(", ")})`;
}
