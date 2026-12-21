import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { copy, DISCLAIMER } from "@/content/copy";
import { homeScreen } from "./home-screen.ts";
import { filesUnder } from "./source-files.ts";

const OPEN_LINES = [
  "Ajinkyans is a private photograph archive built by alumni of Sainik School Satara.",
  "It is free. The school does not run it.",
  "The photographs on your phone are how it grows.",
  "You will need your school number and the year you passed out.",
] as const;

const VOUCHING_LEDE =
  "A school-number index of photographs from the houses, parades, and batches of Sainik School Satara. Browsing and uploading stay free. Outsiders stay out until one verified alumnus recognises your school number.";

const VOUCHING_POINTS = [
  { title: "Peer vouch", body: "A new member waits until one verified Ajinkyan confirms their school number." },
  { title: "Batch years", body: "Every pass-out year has a stable address, ready for a reunion." },
  { title: "Private photographs", body: "Pictures are stripped of location data and are not offered to search engines." },
] as const;

describe("home screen", () => {
  it("shows the four lines and the shared button when vouching is off, without a peer-vouch sentence", () => {
    const screen = homeScreen(false);
    assert.equal(screen.mode, "open");
    if (screen.mode !== "open") return;
    assert.deepEqual(screen.lines, OPEN_LINES);
    assert.equal(screen.button, "Continue with Google");
    assert.equal(screen.button, copy.login.continue);
    const text = screen.lines.join(" ");
    assert.equal(text.includes("Peer vouch"), false);
    assert.equal(text.includes("verified alumnus"), false);
    assert.equal(text.includes(VOUCHING_POINTS[0].body), false);
  });

  it("keeps the vouching lede and points when vouching is on", () => {
    const screen = homeScreen(true);
    assert.equal(screen.mode, "vouching");
    if (screen.mode !== "vouching") return;
    assert.equal(screen.lede, VOUCHING_LEDE);
    assert.deepEqual(screen.points, VOUCHING_POINTS);
    assert.equal(screen.lede, copy.home.lede);
    assert.deepEqual(screen.points, copy.home.points);
    assert.equal(screen.button, copy.login.continue);
  });
});

// The landing page cannot know how many photographs there are (public_counts() gives alumni and batches only),
// so none of its words may claim a number of photographs, "none" included.
const PHOTO_COUNT_CLAIM = /\bno (?:photo|photograph|picture)s?\b|\b(?:photo|photograph|picture)s? yet\b|\bempty\b/i;

describe("landing words about photographs", () => {
  it("make no claim about how many photographs there are, whichever mode is shown", () => {
    const words = [...copy.home.lines, copy.home.lede, ...copy.home.points.flatMap((p) => [p.title, p.body])];
    for (const line of words) assert.equal(PHOTO_COUNT_CLAIM.test(line), false, line);
  });
});

describe("homepage boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("keeps the four lines in copy and has the page call homeScreen", () => {
    const copySource = readFileSync(join(root, "content/copy/home.ts"), "utf8");
    const screenSource = readFileSync(join(root, "lib/home-screen.ts"), "utf8");
    const page = readFileSync(join(root, "app/(public)/page.tsx"), "utf8");
    const login = readFileSync(join(root, "components/login-form.tsx"), "utf8");
    for (const line of OPEN_LINES) {
      assert.equal(copySource.includes(line), true);
      assert.equal(screenSource.includes(line), false);
      assert.equal(page.includes(line), false);
    }
    assert.match(page, /homeScreen\(/);
    assert.match(page, /homePath\(/);
    assert.match(page, /data-home/);
    const layout = readFileSync(join(root, "components/page-shell.tsx"), "utf8");
    const footer = readFileSync(join(root, "components/site-footer.tsx"), "utf8");
    assert.match(layout, /has-\[\[data-home\]\]:min-h-0/);
    assert.match(footer, /peer-has-\[\[data-home\]\]:mt-4/);
    assert.match(page, /text-lg/);
    assert.match(page, /text-accent/);
    assert.doesNotMatch(page, /text-gold-500|text-brass/);
    assert.equal(page.includes(DISCLAIMER), false);
    assert.match(login, /copy\.login\.continue/);
    assert.match(login, /TurnstileField/);
    assert.doesNotMatch(login, /copy\.home\.signIn/);
    assert.match(login, /w-full/);
  });

  it("fails when a view uses brass text and still allows the footer border", () => {
    const offenders = filesUnder(root, (name) => name.endsWith(".tsx")).filter((path) => /text-(?:gold-500|brass)/.test(readFileSync(path, "utf8")));
    assert.deepEqual(offenders, []);
    const footer = readFileSync(join(root, "components/site-footer.tsx"), "utf8");
    assert.match(footer, /border-brass/);
    assert.doesNotMatch(footer, /text-gold-500|text-brass/);
  });
});
