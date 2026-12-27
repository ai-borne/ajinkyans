import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parsePublicCounts } from "@ajinkyans/core";
import { copy, DISCLAIMER } from "@/content/copy";
import { filesUnder } from "@/lib/source-files";
import { homeScreen } from "./home-screen.ts";

const TITLE = "You still remember your school number…";
const LINE = "Free and private archive.";
const NOTICE = "An alumni-built archive.";

const joined = (alumni: number, batches: number) => parsePublicCounts([{ alumni, batches }]);

describe("home screen", () => {
  it("is Sunil's words: a title, the sign-in button and one line", () => {
    assert.deepEqual(homeScreen(joined(0, 0)), { title: TITLE, counts: null, line: LINE });
  });

  it("leaves the count out at 99 alumni and gives the exact figures at 100", () => {
    assert.equal(homeScreen(joined(99, 20)).counts, null);
    assert.equal(homeScreen(joined(100, 20)).counts, "100 alumni from 20 batches have joined.");
    assert.equal(homeScreen(null).counts, null);
  });
});

// The home page cannot know how many photographs there are (public_counts() gives alumni and batches only),
// so none of its words may claim a number of photographs, "none" included.
const PHOTO_COUNT_CLAIM = /\bno (?:photo|photograph|picture)s?\b|\b(?:photo|photograph|picture)s? yet\b|\bempty\b/i;

describe("home page words about photographs", () => {
  it("make no claim about how many photographs there are", () => {
    const { title, line } = homeScreen(null);
    for (const words of [title, line, copy.home.notice]) assert.equal(PHOTO_COUNT_CLAIM.test(words), false, words);
  });
});

describe("homepage boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("keeps the words in copy, the choices in the view-model, and only the drawing in the page", () => {
    const copySource = readFileSync(join(root, "content/copy/home.ts"), "utf8");
    const screenSource = readFileSync(join(root, "view-models/home-screen.ts"), "utf8");
    const page = readFileSync(join(root, "app/(home)/page.tsx"), "utf8");
    const login = readFileSync(join(root, "components/login-form.tsx"), "utf8");
    for (const words of [TITLE, LINE, NOTICE]) {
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
    // Each button's words and shape are in one place, the same for every way to sign in.
    const button = readFileSync(join(root, "components/provider-button.tsx"), "utf8");
    assert.match(readFileSync(join(root, "components/sign-in.tsx"), "utf8"), /copy\.login\.continue/);
    assert.match(login, /TurnstileField/);
    assert.doesNotMatch(login, /copy\.home\.signIn/);
    assert.match(button, /w-full/);
  });

  it("fails when a view uses brass text", () => {
    const offenders = filesUnder(root, (name) => name.endsWith(".tsx")).filter((path) => /text-(?:gold-500|brass)/.test(readFileSync(path, "utf8")));
    assert.deepEqual(offenders, []);
  });
});
