import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy } from "../content/copy/index.ts";
import { distinctColours, decodePng, pngSize } from "./png.ts";
import { parseTokens, resolveToken } from "./css-tokens.ts";
import { SOCIAL_IMAGE, siteMetadata, siteViewport, socialImageTag } from "./site-metadata.ts";
import { SITE_ORIGIN } from "./site-origin.ts";
import { filesUnder } from "./source-files.ts";

const publicDir = join(import.meta.dirname, "../public");
const image = () => readFileSync(join(publicDir, SOCIAL_IMAGE.path));
const openGraph = siteMetadata.openGraph as { title: string; description: string; url: string; siteName: string; type: string; images: Array<Record<string, unknown>> };
const twitter = siteMetadata.twitter as { card: string; title: string; description: string; images: string[] };

describe("sharing text", () => {
  it("takes the page title and description from content/copy, with the title in front of every other page's name", () => {
    assert.deepEqual(siteMetadata.title, { default: copy.meta.title, template: `%s · ${copy.meta.title}` });
    assert.equal(siteMetadata.description, copy.meta.description);
  });

  it("takes the preview card's title, line and picture text from content/copy", () => {
    assert.equal(openGraph.title, copy.meta.title);
    assert.equal(openGraph.description, copy.meta.social);
    assert.equal(openGraph.siteName, copy.brand);
    assert.equal(openGraph.images[0]?.alt, copy.meta.imageAlt);
    assert.equal(twitter.title, copy.meta.title);
    assert.equal(twitter.description, copy.meta.social);
  });

  it("asks for the large picture card, and names the same picture everywhere", () => {
    assert.equal(openGraph.type, "website");
    assert.equal(twitter.card, "summary_large_image");
    assert.equal(openGraph.images[0]?.url, SOCIAL_IMAGE.path);
    assert.deepEqual(twitter.images, [SOCIAL_IMAGE.path]);
    assert.equal(openGraph.url, SITE_ORIGIN);
    assert.equal(String(siteMetadata.metadataBase), `${SITE_ORIGIN}/`);
  });

  it("links the manifest and the icons that the install and the tab use", () => {
    assert.equal(siteMetadata.manifest, "/manifest.webmanifest");
    const icons = siteMetadata.icons as { icon: Array<{ url: string }>; apple: string };
    assert.deepEqual(icons.icon.map((icon) => icon.url).sort(), ["/favicon.ico", "/icon.svg"]);
    assert.equal(icons.apple, "/apple-touch-icon.png");
  });

  it("is the same for everyone: plain data, with nothing read from a member, a request or a database", () => {
    const walk = (value: unknown): void => {
      assert.notEqual(typeof value, "function");
      if (value && typeof value === "object") Object.values(value).forEach(walk);
    };
    walk(siteMetadata);
    assert.doesNotMatch(JSON.stringify(siteMetadata), /school number|passout|batch|@|token|photograph of/i);
  });

  it("names the sharing picture in one place, which the batch page's own preview card uses too", () => {
    assert.deepEqual(socialImageTag, { url: SOCIAL_IMAGE.path, width: 1200, height: 630, alt: copy.meta.imageAlt });
    const offenders = filesUnder(join(import.meta.dirname, "../app"), (name) => /\.tsx?$/.test(name) && !name.includes(".test."))
      .filter((path) => readFileSync(path, "utf8").includes("/og.png"));
    assert.deepEqual(offenders, []);
  });
});

describe("sharing image", () => {
  it("is 1200 by 630, the size WhatsApp, Facebook and X draw it at", () => {
    assert.deepEqual(pngSize(image()), { width: 1200, height: 630 });
    assert.deepEqual([openGraph.images[0]?.width, openGraph.images[0]?.height], [1200, 630]);
    assert.deepEqual([SOCIAL_IMAGE.width, SOCIAL_IMAGE.height], [1200, 630]);
  });

  it("is a drawn picture, not the blank one it replaces", () => {
    const file = image();
    assert.ok(file.length > 20_000, `og.png is only ${file.length} bytes`);
    assert.ok(distinctColours(decodePng(file)) >= 8, "og.png has too few colours to hold a name and a tagline");
  });

  it("stays small enough that a phone on a poor connection can fetch it for a preview", () => {
    assert.ok(image().length < 300 * 1024, `og.png is ${image().length} bytes, over the 300 KB WhatsApp limit used here`);
  });
});

describe("the words in the sharing image", () => {
  it("come from content/copy: the name, the line under it and the school", () => {
    assert.ok(copy.brand.length > 0 && copy.meta.social.length > 0 && copy.home.eyebrow.length > 0);
    assert.match(copy.meta.imageAlt, new RegExp(copy.brand));
  });
});

describe("the viewport", () => {
  const tokens = parseTokens(readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8"));

  it("covers the whole screen, so the app can pad itself for the notch and the home indicator", () => {
    assert.equal(siteViewport.viewportFit, "cover");
    assert.equal(siteViewport.width, "device-width");
    assert.equal(siteViewport.initialScale, 1);
    // Zoom is never locked: people who need larger text must be able to pinch.
    assert.equal(siteViewport.maximumScale, undefined);
    assert.equal(siteViewport.userScalable, undefined);
  });

  it("colours the phone's own bar with the page colour of each theme, read from the tokens", () => {
    const themeColor = siteViewport.themeColor as Array<{ media: string; color: string }>;
    assert.deepEqual(
      themeColor.map((entry) => [entry.media, entry.color.toLowerCase()]),
      [
        ["(prefers-color-scheme: light)", resolveToken(tokens, "--color-surface", "light").toLowerCase()],
        ["(prefers-color-scheme: dark)", resolveToken(tokens, "--color-surface", "dark").toLowerCase()],
      ],
    );
  });

  it("is the one the root layout exports", () => {
    const layout = readFileSync(join(import.meta.dirname, "../app/layout.tsx"), "utf8");
    assert.match(layout, /export const viewport(?:: Viewport)? = siteViewport/);
  });
});
