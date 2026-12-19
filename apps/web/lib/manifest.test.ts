import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { parseTokens, resolveToken } from "./css-tokens.ts";
import { decodePng, distinctColours, pngSize } from "./png.ts";

const root = join(import.meta.dirname, "..");
const publicFile = (path: string) => join(root, "public", path.replace(/^\//, ""));
const tokens = parseTokens(readFileSync(join(root, "app/globals.css"), "utf8"));
const color = (role: string) => resolveToken(tokens, `--color-${role}`).toLowerCase();

type Icon = { src: string; sizes: string; type: string; purpose?: string };
const manifest = JSON.parse(readFileSync(publicFile("manifest.webmanifest"), "utf8")) as {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope?: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: Icon[];
};

describe("manifest.webmanifest", () => {
  it("takes its name and description from content/copy", () => {
    assert.equal(manifest.name, copy.brand);
    assert.equal(manifest.short_name, copy.brand);
    assert.equal(manifest.description, copy.meta.social);
  });

  it("takes its colours from the tokens in globals.css: maroon for the bar, parchment while it opens", () => {
    assert.equal(manifest.theme_color.toLowerCase(), color("action"));
    assert.equal(manifest.background_color.toLowerCase(), color("surface"));
  });

  it("opens the landing page on its own, as an installed app", () => {
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.display, "standalone");
  });

  it("lists a 192 and a 512 icon, and a maskable one, as PNG files", () => {
    const sizes = (purpose: string) => manifest.icons.filter((icon) => (icon.purpose ?? "any") === purpose && icon.type === "image/png").map((icon) => icon.sizes);
    assert.deepEqual(sizes("any").sort(), ["192x192", "512x512"]);
    assert.ok(sizes("maskable").includes("512x512"), "no maskable 512 icon");
  });

  it("points every icon at a file that exists and really has the size it claims", () => {
    for (const icon of manifest.icons) {
      assert.ok(existsSync(publicFile(icon.src)), `${icon.src} does not exist`);
      if (icon.type !== "image/png") continue;
      const { width, height } = pngSize(readFileSync(publicFile(icon.src)));
      assert.equal(icon.sizes, `${width}x${height}`, `${icon.src} claims ${icon.sizes} but is ${width}x${height}`);
    }
  });

  it("keeps each maskable icon's mark inside the safe circle: the corners and edges are plain background", () => {
    for (const icon of manifest.icons.filter((entry) => entry.purpose === "maskable")) {
      const png = decodePng(readFileSync(publicFile(icon.src)));
      const pixel = (x: number, y: number) => [...png.pixels.slice((y * png.width + x) * png.channels, (y * png.width + x) * png.channels + 3)];
      const corner = pixel(0, 0);
      assert.deepEqual(corner, hex(color("action")), `${icon.src} corner is not the action colour`);
      for (const [x, y] of [[0, png.height - 1], [png.width - 1, 0], [png.width - 1, png.height - 1], [png.width / 2, 0], [0, png.height / 2]] as const) {
        assert.deepEqual(pixel(x, y), corner, `${icon.src} is not full bleed at ${x},${y}`);
      }
      if (png.channels === 4) assert.equal(png.pixels[3], 255, `${icon.src} must be opaque`);
      assert.ok(distinctColours(png) >= 2, `${icon.src} is blank`);
    }
  });

  it("uses no icon that is blank", () => {
    for (const icon of manifest.icons.filter((entry) => entry.type === "image/png")) {
      assert.ok(distinctColours(decodePng(readFileSync(publicFile(icon.src)))) >= 2, `${icon.src} is blank`);
    }
  });
});

function hex(value: string): number[] {
  return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
}

describe("the other icons", () => {
  it("has an apple-touch-icon.png of 180 by 180 with no transparency, which iPhones would paint black", () => {
    const png = decodePng(readFileSync(publicFile("apple-touch-icon.png")));
    assert.deepEqual([png.width, png.height], [180, 180]);
    if (png.channels === 4) for (let at = 3; at < png.pixels.length; at += 4) assert.equal(png.pixels[at], 255);
  });

  it("has a favicon.ico that holds real PNG pictures at the sizes it lists", () => {
    const ico = readFileSync(publicFile("favicon.ico"));
    assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2)], [0, 1], "not an icon file");
    const count = ico.readUInt16LE(4);
    assert.ok(count >= 2, "favicon.ico should hold at least two sizes");
    const sizes: number[] = [];
    for (let i = 0; i < count; i++) {
      const entry = 6 + i * 16;
      const size = ico[entry] || 256;
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      assert.deepEqual(pngSize(ico.subarray(offset, offset + length)), { width: size, height: size });
      sizes.push(size);
    }
    assert.ok(sizes.includes(16) && sizes.includes(32), `sizes are ${sizes.join(", ")}`);
  });

  it("keeps icon.svg in the token colours too, since an SVG cannot import them", () => {
    const svg = readFileSync(publicFile("icon.svg"), "utf8");
    const fills = [...svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((match) => (match[1] as string).toLowerCase());
    assert.deepEqual([...new Set(fills)].sort(), [color("action"), color("surface")].sort());
  });

  it("draws icon.svg's letter as an outline, so every browser shows the same shape and no system font is needed", () => {
    const svg = readFileSync(publicFile("icon.svg"), "utf8");
    assert.doesNotMatch(svg, /<text|font-family/);
    assert.match(svg, /<path[^>]*\sd="M[^"]+"/);
  });
});
