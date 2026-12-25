import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parsePublicCounts } from "@ajinkyans/core";
import { copy, DISCLAIMER } from "@/content/copy";
import { filesUnder } from "@/lib/source-files";
import { homeScreen } from "./home-screen.ts";

const TITLE = "The archive of Ajinkyans";
const LINES = ["Photographs of Sainik School Satara, kept by its alumni.", "It is free and private. The school does not run it."];
const NEEDS = ["A Google account", "Your school number", "The year you passed out"];
const VOUCH = "One verified alumnus to confirm your school number";

const joined = (alumni: number, batches: number) => parsePublicCounts([{ alumni, batches }]);
const shown = (vouchingEnabled: boolean, counts = joined(0, 0)) => homeScreen({ counts, vouchingEnabled });

describe("home screen", () => {
  it("is a title, two short lines, the sign-in button and what a new member will need", () => {
    const screen = shown(false);
    assert.equal(screen.title, TITLE);
    assert.deepEqual(screen.lines, LINES);
    assert.equal(screen.button, copy.login.continue);
    assert.equal(screen.need.title, "What you will need");
    assert.deepEqual(screen.need.items, NEEDS);
  });

  it("asks for a verified alumnus as well only while vouching is on", () => {
    assert.deepEqual(shown(true).need.items, [...NEEDS, VOUCH]);
    assert.equal(shown(false).need.items.includes(VOUCH), false);
  });

  // The browser tests can only see the page with vouching on, so where the button lands is proven for both ways by this.
  it("is the same down to the button whether vouching is on or off", () => {
    const { need: _on, ...on } = shown(true);
    const { need: _off, ...off } = shown(false);
    assert.deepEqual(on, off);
  });

  it("leaves the count out at 99 alumni and gives the exact figures at 100", () => {
    assert.equal(shown(false, joined(99, 20)).counts, null);
    assert.equal(shown(false, joined(100, 20)).counts, "100 alumni from 20 batches have joined.");
    assert.equal(shown(false, null).counts, null);
  });
});

// The home page cannot know how many photographs there are (public_counts() gives alumni and batches only),
// so none of its words may claim a number of photographs, "none" included.
const PHOTO_COUNT_CLAIM = /\bno (?:photo|photograph|picture)s?\b|\b(?:photo|photograph|picture)s? yet\b|\bempty\b/i;

describe("home page words about photographs", () => {
  it("make no claim about how many photographs there are, whether vouching is on or off", () => {
    for (const vouching of [true, false]) {
      const { title, lines, need } = shown(vouching);
      for (const line of [title, ...lines, need.title, ...need.items]) assert.equal(PHOTO_COUNT_CLAIM.test(line), false, line);
    }
  });
});

describe("homepage boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("keeps the words in copy, the choices in the view-model, and only the drawing in the page", () => {
    const copySource = readFileSync(join(root, "content/copy/home.ts"), "utf8");
    const screenSource = readFileSync(join(root, "view-models/home-screen.ts"), "utf8");
    const page = readFileSync(join(root, "app/(public)/page.tsx"), "utf8");
    const login = readFileSync(join(root, "components/login-form.tsx"), "utf8");
    for (const words of [TITLE, ...LINES, ...NEEDS, VOUCH]) {
      assert.equal(copySource.includes(words), true, words);
      assert.equal(screenSource.includes(words), false, words);
      assert.equal(page.includes(words), false, words);
    }
    // Plain values in, plain values out, so a phone app can call it: nothing of React or the browser.
    assert.doesNotMatch(screenSource, /from "(?:react|next)|use client|window|document/);
    assert.match(page, /homeScreen\(/);
    assert.doesNotMatch(page, /copy\./);
    assert.match(page, /homePath\(/);
    assert.match(page, /data-home/);
    const layout = readFileSync(join(root, "components/page-shell.tsx"), "utf8");
    const footer = readFileSync(join(root, "components/site-footer.tsx"), "utf8");
    assert.match(layout, /has-\[\[data-home\]\]:min-h-0/);
    assert.match(footer, /peer-has-\[\[data-home\]\]:mt-4/);
    assert.match(page, /text-lg/);
    assert.equal(page.includes(DISCLAIMER), false);
    assert.match(login, /copy\.login\.continue/);
    assert.match(login, /TurnstileField/);
    assert.doesNotMatch(login, /copy\.home\.signIn/);
    assert.match(login, /w-full/);
  });

  it("fails when a view uses brass text", () => {
    const offenders = filesUnder(root, (name) => name.endsWith(".tsx")).filter((path) => /text-(?:gold-500|brass)/.test(readFileSync(path, "utf8")));
    assert.deepEqual(offenders, []);
  });
});
