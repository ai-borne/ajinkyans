// The web pages that the brand pictures are drawn from: the sharing image and the app icons. A script opens each one
// in a browser and saves a screenshot (scripts/brand-images.ts). Nothing here holds a colour, a font address or a
// sentence of its own: the caller hands them in, from the tokens in globals.css and from content/copy.

export type BrandInput = {
  colors: { background: string; onBackground: string; muted: string; accent: string };
  fonts: { sans: string };
  // The heading weight and tracking from the tokens in globals.css: the name and the icon's letter are set the way headings are.
  heading: { weight: number; tracking: string };
  text: { name: string; eyebrow: string; tagline: string; host: string; mark: string };
};

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function document(input: BrandInput, body: string, css: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<style>
@font-face { font-family: "Brand Sans"; font-weight: 400 700; src: url("${input.fonts.sans}") format("woff2"); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: transparent; }
${css}
</style></head><body>${body}</body></html>`;
}

export function socialImagePage(input: BrandInput): string {
  const { colors, text, heading } = input;
  const css = `
.card { position: relative; width: 1200px; height: 630px; overflow: hidden; background: ${colors.background}; color: ${colors.onBackground}; font-family: "Brand Sans", sans-serif; }
.copy { position: absolute; left: 88px; top: 150px; width: 690px; }
.eyebrow { font-size: 28px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: ${colors.muted}; }
.rule { width: 96px; height: 6px; margin: 28px 0; background: ${colors.accent}; }
.name { font-family: "Brand Sans", sans-serif; font-weight: ${heading.weight}; letter-spacing: ${heading.tracking}; font-size: 148px; line-height: 1; }
.tagline { margin-top: 28px; font-size: 38px; line-height: 1.35; text-wrap: balance; color: ${colors.muted}; }
.mark { position: absolute; right: 88px; top: 165px; width: 300px; height: 300px; border-radius: 50%; background: ${colors.onBackground}; color: ${colors.background}; display: flex; align-items: center; justify-content: center; font-family: "Brand Sans", sans-serif; font-weight: ${heading.weight}; font-size: 230px; line-height: 1; padding-bottom: 14px; }
.host { position: absolute; left: 88px; bottom: 52px; font-size: 26px; letter-spacing: 0.04em; color: ${colors.muted}; }
.band { position: absolute; left: 0; right: 0; bottom: 0; height: 14px; background: ${colors.accent}; }`;
  const body = `<main class="card">
<div class="copy"><p class="eyebrow">${escapeHtml(text.eyebrow)}</p><div class="rule"></div><h1 class="name">${escapeHtml(text.name)}</h1><p class="tagline">${escapeHtml(text.tagline)}</p></div>
<div class="mark" aria-hidden="true">${escapeHtml(text.mark)}</div>
<p class="host">${escapeHtml(text.host)}</p><div class="band"></div></main>`;
  return document(input, body, css);
}

export type IconShape = "rounded" | "maskable" | "square";

// "rounded" is an ordinary icon with transparent corners. "maskable" is edge to edge with a smaller letter, because
// phones cut it to their own shape and keep only the middle 80%. "square" is edge to edge, for iPhones.
export function iconPage(input: BrandInput, options: { size: number; shape: IconShape }): string {
  const { colors, text, heading } = input;
  const { size, shape } = options;
  const letter = Math.round(size * (shape === "maskable" ? 0.46 : 0.62) * 100) / 100;
  const radius = shape === "rounded" ? "border-radius: 12.5%;" : "";
  const css = `
.icon { width: ${size}px; height: ${size}px; background: ${colors.background}; color: ${colors.onBackground}; ${radius} display: flex; align-items: center; justify-content: center; font-family: "Brand Sans", sans-serif; font-weight: ${heading.weight}; font-size: ${letter}px; line-height: 1; padding-bottom: ${Math.round(size * 0.04)}px; }`;
  return document(input, `<div class="icon" role="img" aria-label="${escapeHtml(text.name)}">${escapeHtml(text.mark)}</div>`, css);
}
