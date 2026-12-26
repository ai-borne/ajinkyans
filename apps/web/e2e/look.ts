import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { toRgbText } from "../lib/contrast.ts";
import { parseTokens, pixels, resolveToken } from "../lib/css-tokens.ts";
import type { Scheme } from "./schemes.ts";

// Measures a screen in a real browser against the shared look. What the look asks for comes from the tokens in
// app/globals.css (content/design-tokens.test.ts holds those to the agreed numbers), so nothing is written down twice.

const css = readFileSync(join(import.meta.dirname, "../app/globals.css"), "utf8");

/** What the look asks of a screen this wide. */
export function lookAt(width: number, scheme: Scheme) {
  const tokens = parseTokens(css, width);
  const size = (name: string) => pixels(resolveToken(tokens, name));
  return {
    touch: size("--spacing-touch"),
    margin: size("--spacing-gutter"),
    title: size("--text-title"),
    frontTitle: size("--text-front"),
    reading: size("--container-reading"),
    divider: toRgbText(resolveToken(tokens, "--color-border-subtle", scheme)),
  };
}

export type Measured = {
  /** Every control's own room, by name. */
  controls: { name: string; width: number; height: number }[];
  /** Words, controls and pictures that lie over each other, leave their control, or pass the edge of the screen. */
  clashes: string[];
  /** How far the page, or a sheet on it, can be moved sideways. */
  sideways: number;
  /** The widest line of plain words. */
  widestLine: number;
  /** The left edge of the header's first words, the page and the footer, where the screen has them. */
  leftEdges: number[];
  /** How far what the header holds runs into its right side margin. */
  pastHeaderMargin: number;
  /** The line under the header, above the footer and above the tab bar, where the screen has them. */
  dividers: string[];
  titles: number[];
};

/** A sheet slides up as it opens. It is measured where it comes to rest, not on its way there. */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
}

export async function measure(page: Page): Promise<Measured> {
  await settled(page);
  return page.evaluate((screenWidth) => {
    // Letters stand a little taller than the line they are set on, so this much is not a clash.
    const LEEWAY = 3;
    const CONTROLS = "a[href], button, input:not([type=hidden]), select, textarea, summary";
    type Box = { left: number; top: number; right: number; bottom: number };
    type Piece = Box & { name: string; layer: Element | null; scroller: Element | null };

    const shown = (element: Element) => element.checkVisibility({ visibilityProperty: true });
    const nameOf = (element: Element) => `${element.tagName.toLowerCase()} "${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40)}"`;
    // A tick box or a choice is pressed through the label around it.
    const target = (control: Element) => (control.matches("[type=radio], [type=checkbox]") ? (control.closest("label") ?? control) : control);
    // What floats over the page (the tab bar, the Add button, a sheet) is meant to, so it is compared only with itself.
    const layerOf = (element: Element | null): Element | null =>
      !element || ["fixed", "absolute"].includes(getComputedStyle(element).position) ? element : layerOf(element.parentElement);
    const scrollerOf = (element: Element | null): Element | null =>
      !element || ["auto", "scroll"].includes(getComputedStyle(element).overflowY) ? element : scrollerOf(element.parentElement);
    /** A piece as another one meets it: whole if they scroll together, and if not, only the part its scrolling areas show: a row of photographs has one of its own inside the sheet's. */
    const metBy = (piece: Piece, other: Piece): Box => {
      let { top, bottom } = piece;
      for (let area = piece.scroller; area && area !== other.scroller; area = scrollerOf(area.parentElement)) {
        const edge = area.getBoundingClientRect();
        [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)];
      }
      return { ...piece, top, bottom };
    };
    // A post's photographs lie side by side and stop one at a time. It is the one thing meant to be swiped sideways, and it hides the
    // ones to either side. Anything else that can be moved sideways is a fault.
    const swiped = (element: Element) => getComputedStyle(element).scrollSnapType.startsWith("x mandatory");
    /** The part of a box that can be seen: whatever cuts off or scrolls its content hides the rest. */
    const seen = (box: Box, from: Element | null): Box | null => {
      let { left, top, right, bottom } = box;
      for (let around = from; around; around = around.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(around);
        const edge = around.getBoundingClientRect();
        if (overflowX === "hidden" || swiped(around)) [left, right] = [Math.max(left, edge.left), Math.min(right, edge.right)];
        if (overflowY === "hidden") [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)];
      }
      return right - left > 1 && bottom - top > 1 ? { left, top, right, bottom } : null;
    };

    const controls = [...document.querySelectorAll(CONTROLS)].filter((control) => shown(control) && !control.closest("[aria-hidden=true]"));
    const targets = new Map(controls.map((control) => [target(control), nameOf(target(control))]));
    const pieces: Piece[] = [];
    const clashes: string[] = [];
    let widestLine = 0;
    const add = (box: Box, element: Element, name: string) => {
      const visible = seen(box, element.parentElement);
      if (visible) pieces.push({ ...visible, name, layer: layerOf(element), scroller: scrollerOf(element.parentElement) });
    };

    for (const [element, name] of targets) add(element.getBoundingClientRect(), element, name);
    for (const image of document.querySelectorAll("img")) {
      if (shown(image) && ![...targets.keys()].some((control) => control.contains(image))) add(image.getBoundingClientRect(), image, "picture");
    }

    // Every icon in a control is drawn in a square, so one that is not has been squeezed. A count on an icon leaves most of it bare.
    for (const [element, name] of targets) {
      for (const icon of element.querySelectorAll("svg")) {
        const { left, top, right, bottom, width, height } = icon.getBoundingClientRect();
        if (Math.abs(width - height) > 1) clashes.push(`the icon of ${name} is squeezed`);
        for (const count of [...element.querySelectorAll("span")].filter((span) => getComputedStyle(span).position === "absolute" && !span.contains(icon))) {
          const over = count.getBoundingClientRect();
          const covered = Math.max(0, Math.min(right, over.right) - Math.max(left, over.left)) * Math.max(0, Math.min(bottom, over.bottom) - Math.max(top, over.top));
          if (covered > (width * height) / 4) clashes.push(`the count of ${name} hides its icon`);
        }
      }
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const words = walker.currentNode;
      const parent = words.parentElement;
      if (!parent || !words.textContent?.trim() || parent.closest("script, style, option, title, desc") || !shown(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(words);
      const name = `words "${words.textContent.trim().slice(0, 40)}"`;
      const control = [...targets.keys()].find((element) => element.contains(parent));
      const lines = [...range.getClientRects()].map((line) => seen(line, parent)).filter((line) => line !== null);
      if (lines.length === 0) continue;
      const box = {
        left: Math.min(...lines.map((line) => line.left)),
        top: Math.min(...lines.map((line) => line.top)),
        right: Math.max(...lines.map((line) => line.right)),
        bottom: Math.max(...lines.map((line) => line.bottom)),
      };
      if (control) {
        const room = control.getBoundingClientRect();
        if (box.left < room.left - 1 || box.right > room.right + 1 || box.top < room.top - LEEWAY || box.bottom > room.bottom + LEEWAY) clashes.push(`${name} leave ${targets.get(control)}`);
        continue;
      }
      widestLine = Math.max(widestLine, ...lines.map((line) => line.right - line.left));
      // Line by line: a sentence with a link in it runs round the link.
      for (const line of lines) add(line, parent, name);
    }

    for (const [index, one] of pieces.entries()) {
      if (one.left < -1 || one.right > screenWidth + 1) clashes.push(`${one.name} passes the edge of the screen`);
      for (const other of pieces.slice(index + 1)) {
        if (one.layer !== other.layer || one.name === other.name) continue;
        const [first, second] = [metBy(one, other), metBy(other, one)];
        const across = Math.min(first.right, second.right) - Math.max(first.left, second.left);
        const down = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
        if (across > LEEWAY && down > LEEWAY) clashes.push(`${one.name} lies over ${other.name}`);
      }
    }

    const scrolls = [...document.querySelectorAll("*")].filter((element) => ["auto", "scroll"].includes(getComputedStyle(element).overflowX) && !swiped(element));
    const banner = document.querySelector("header:not(main header)");
    const footer = document.querySelector("footer");
    const tabBar = [...document.querySelectorAll("nav")].find((nav) => shown(nav) && getComputedStyle(nav).position === "fixed");
    const bar = banner?.firstElementChild;
    const margin = bar ? bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight) : 0;
    const pastMargin = Math.max(0, ...[...(bar?.querySelectorAll("a, button") ?? [])].filter(shown).map((held) => held.getBoundingClientRect().right - margin));
    const edges = [[...(bar?.querySelectorAll("a, p") ?? [])].find(shown), document.querySelector("main"), footer?.querySelector("nav")];
    return {
      controls: [...targets].map(([element, name]) => {
        const { width, height } = element.getBoundingClientRect();
        return { name, width: Math.round(width * 10) / 10, height: Math.round(height * 10) / 10 };
      }),
      clashes: [...new Set(clashes)],
      sideways: Math.max(document.documentElement.scrollWidth - screenWidth, ...scrolls.map((element) => element.scrollWidth - element.clientWidth)),
      widestLine: Math.round(widestLine),
      leftEdges: edges.flatMap((element) => (element ? [Math.round(element.getBoundingClientRect().left)] : [])),
      pastHeaderMargin: Math.round(pastMargin),
      dividers: [
        ...(banner ? [getComputedStyle(banner).borderBottomColor] : []),
        ...(footer ? [getComputedStyle(footer).borderTopColor] : []),
        ...(tabBar ? [getComputedStyle(tabBar).borderTopColor] : []),
      ],
      titles: [...document.querySelectorAll("h1")].map((title) => parseFloat(getComputedStyle(title).fontSize)),
    };
  }, page.viewportSize()!.width);
}

/** Doubles the letters, as somebody does who sets large text in the browser: every size here is a multiple of the root's. */
export async function doubleTheLetters(page: Page): Promise<void> {
  const before = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.waitForFunction((size) => parseFloat(getComputedStyle(document.body).fontSize) === size * 2, before);
}
