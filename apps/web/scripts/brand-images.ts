// Draws the brand pictures in public/: og.png (1200x630), icon-192.png, icon-512.png, icon-maskable-512.png,
// apple-touch-icon.png and favicon.ico. Colours come from the tokens in app/globals.css and every word from
// content/copy, so a change to either is one command away from reaching the pictures:
//
//   pnpm --filter web brand:images
//
// It uses Playwright's Chromium (a dev dependency since the speed budget phase; install the browser once with
// `pnpm --filter web exec playwright install chromium`). PLAYWRIGHT_MODULE points it at another Playwright install and
// CHROMIUM_PATH at another browser, if needed. The pictures are drawn the same way every time: lib/manifest.test.ts and
// lib/metadata.test.ts check the result, so a stale picture fails the build and tells you to run this again.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { copy } from "../content/copy/index.ts";
import { type BrandInput, type IconShape, iconPage, socialImagePage } from "../lib/brand-pages.ts";
import { parseTokens, resolveToken } from "../lib/css-tokens.ts";
import { buildIco } from "../lib/ico.ts";
import { SITE_ORIGIN } from "../lib/site-metadata.ts";

const root = join(import.meta.dirname, "..");
const tokens = parseTokens(readFileSync(join(root, "app/globals.css"), "utf8"));
const color = (name: string) => resolveToken(tokens, `--color-${name}`);
const font = (file: string) => `data:font/woff2;base64,${readFileSync(join(root, "public/fonts", file)).toString("base64")}`;

const input: BrandInput = {
  colors: { background: color("action"), onBackground: color("on-action"), muted: color("cream-100"), accent: color("gold-500") },
  fonts: { sans: font("inter-latin.woff2") },
  heading: { weight: Number(resolveToken(tokens, "--heading-weight")), tracking: resolveToken(tokens, "--heading-tracking") },
  text: {
    name: copy.brand,
    eyebrow: copy.home.eyebrow,
    tagline: copy.meta.social,
    host: new URL(SITE_ORIGIN).host,
    mark: copy.brand.charAt(0),
  },
};

type Browser = { newPage: (options: object) => Promise<Page>; close: () => Promise<void> };
type Page = {
  setContent: (html: string) => Promise<void>;
  evaluate: (script: string) => Promise<unknown>;
  screenshot: (options: object) => Promise<Buffer>;
  close: () => Promise<void>;
};

async function launch(): Promise<Browser> {
  const source = process.env.PLAYWRIGHT_MODULE ?? "playwright";
  try {
    const executablePath = process.env.CHROMIUM_PATH;
    return await createRequire(import.meta.url)(source).chromium.launch(executablePath ? { executablePath } : {});
  } catch (error) {
    throw new Error(`Could not start Chromium through "${source}". Set PLAYWRIGHT_MODULE to a Playwright install.`, { cause: error });
  }
}

async function draw(browser: Browser, html: string, width: number, height: number, transparent: boolean): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate("document.fonts.ready.then(() => document.fonts.load('650 100px \"Brand Sans\"'))");
  const png = await page.screenshot({ type: "png", omitBackground: transparent });
  await page.close();
  return png;
}

const icon = (browser: Browser, size: number, shape: IconShape) => draw(browser, iconPage(input, { size, shape }), size, size, shape === "rounded");

const browser = await launch();
try {
  const out = (name: string, data: Buffer) => writeFileSync(join(root, "public", name), data);
  mkdirSync(join(root, "public"), { recursive: true });
  out("og.png", await draw(browser, socialImagePage(input), 1200, 630, false));
  out("icon-192.png", await icon(browser, 192, "rounded"));
  out("icon-512.png", await icon(browser, 512, "rounded"));
  out("icon-maskable-512.png", await icon(browser, 512, "maskable"));
  out("apple-touch-icon.png", await icon(browser, 180, "square"));
  const sizes = [16, 32, 48];
  out("favicon.ico", buildIco(await Promise.all(sizes.map(async (size) => ({ size, png: await icon(browser, size, "rounded") })))));
} finally {
  await browser.close();
}
