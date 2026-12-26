import type { Page } from "@playwright/test";
import { copy } from "../content/copy/index.ts";
import { MEMBER_PATHS } from "../lib/member-nav.ts";
import { PHOTO_BAR } from "../lib/photo-place.ts";
import { add, post } from "./adding.ts";
import { expect, live, test, tiles } from "./member.ts";
import { standInForBotCheck } from "./stand-ins.ts";
import { standInForUploads } from "./upload-route.ts";

// Throwaway: two tests that failed once on main, each step written down.
type Noted = { noted: string[]; note: (words: string) => void };

const watch = (page: Page) =>
  page.addInitScript((barMark) => {
    const w = window as unknown as Noted;
    w.noted = [];
    w.note = (words) => void w.noted.push(`${Math.round(performance.now())} ${words}`);
    const listen = window.addEventListener.bind(window), stop = window.removeEventListener.bind(window);
    window.addEventListener = ((name: string, ...rest: unknown[]) => { if (name === "scroll") w.note("listens"); return (listen as (...all: unknown[]) => void)(name, ...rest); }) as never;
    window.removeEventListener = ((name: string, ...rest: unknown[]) => { if (name === "scroll") w.note("stops listening"); return (stop as (...all: unknown[]) => void)(name, ...rest); }) as never;
    listen("scroll", () => w.note(`scrolled ${scrollY} of ${document.documentElement.scrollHeight - innerHeight}`));
    for (const name of ["online", "offline", "error", "unhandledrejection", "pagehide"]) listen(name, (event) => w.note(`${name} ${(event as ErrorEvent).message ?? (event as PromiseRejectionEvent).reason ?? ""}`));
    if (navigator.locks) {
      const request = navigator.locks.request.bind(navigator.locks) as (...all: unknown[]) => Promise<unknown>;
      let count = 0;
      navigator.locks.request = ((name: string, ...rest: unknown[]) => {
        const at = `lock ${(count += 1)} ${name.length > 20 ? "one photograph" : name}`;
        const work = rest.pop() as (lock: unknown) => unknown;
        w.note(`${at} asked`);
        const all = request(name, ...rest, (lock: unknown) => { w.note(`${at} given ${lock !== null}`); return work(lock); });
        all.then((value) => w.note(`${at} done ${Array.isArray(value) ? `list of ${value.length}` : String(value)}`), (error) => w.note(`${at} failed ${error}`));
        return all;
      }) as never;
    }
    const decode = window.createImageBitmap.bind(window) as (...all: unknown[]) => Promise<ImageBitmap>;
    window.createImageBitmap = ((...all: unknown[]) => {
      w.note("open asked");
      const made = decode(...all);
      made.then(() => w.note("open done"), (error) => w.note(`open failed ${error}`));
      return made;
    }) as never;
    let copies = 0;
    const write = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, ...rest) {
      const at = `write ${(copies += 1)} (${this.width}x${this.height})`;
      w.note(`${at} asked`);
      return write.call(this, (blob) => { w.note(`${at} done ${blob?.size}`); done(blob); }, ...rest);
    };
    const draw = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (work) => { if (copies > 0 && copies < 9) w.note("frame asked"); return draw((at) => { if (copies > 0 && copies < 9) w.note("frame"); work(at); }); };
    let band = "", away = "";
    new MutationObserver(() => {
      const words = [...document.querySelectorAll("p, span, div, li")].filter((one) => one.children.length === 0 && /Adding \d|not sent|offline|not added|Could not/i.test(one.textContent ?? "")).map((one) => one.textContent).join(" / ");
      if (words !== band) w.note(`says "${(band = words)}"`);
      const now = String(document.querySelector(`[${barMark}]`)?.hasAttribute("data-away"));
      if (now !== away) w.note(`bar away ${(away = now)}`);
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  }, PHOTO_BAR);

const tell = async (page: Page, name: string) => console.log(`\nNOTED ${name}: ${(await page.evaluate(() => (window as unknown as Noted).noted)).join(" | ")}\n`);
const note = (page: Page, words: string) => page.evaluate((words) => (window as unknown as Noted).note(words), words);

test("band", async ({ memberPage: page, picture }) => {
  await watch(page);
  page.on("console", (message) => message.type() === "error" && console.log("CONSOLE", message.text()));
  await standInForBotCheck(page.context());
  const server = await standInForUploads(page.context(), { "made-up.jpg": "lost" });
  await page.goto(MEMBER_PATHS.feed);
  await expect(tiles(page).first().getByRole("img")).toHaveCSS("opacity", "1");
  await live(page);
  const sheet = await add(page, ["made-up.jpg"], picture);
  await note(page, "TEST POSTS");
  await post(sheet, 1);
  const from = Date.now();
  await expect(page.getByText(copy.status.adding(1, 1), { exact: true })).toBeVisible({ timeout: 60_000 }).catch(() => undefined);
  const took = Date.now() - from;
  if (took > 400) await tell(page, `band took ${took}, received ${server.received.length}`);
  expect(took).toBeLessThan(5000);
});
