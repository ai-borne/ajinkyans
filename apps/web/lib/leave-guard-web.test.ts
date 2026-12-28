import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { webLeaveGuard, type GuardedPage } from "./leave-guard-web.ts";
import type { WayOut } from "./leave-guard.ts";

// A made-up browser page: a history that can be walked, and the three things that tell the guard somebody is leaving.
function madeUpPage() {
  const target = new EventTarget();
  const restoring: string[] = [];
  const entries: unknown[] = [{ app: "before" }, { app: "profile" }];
  let at = 1;
  const go = (to: number) => {
    at = to;
    target.dispatchEvent(Object.assign(new Event("popstate"), { state: entries[at] }));
  };
  const page = Object.assign(target, {
    location: { origin: "https://site.test", pathname: "/settings/profile" },
    history: {
      scrollRestoration: "auto",
      get state() {
        return entries[at];
      },
      pushState(state: unknown) {
        restoring.push(this.scrollRestoration);
        entries.splice(at + 1, entries.length, state);
        at += 1;
      },
    },
  }) as unknown as GuardedPage;
  return { page, target, restoring, at: () => at, back: () => go(at - 1), push: (state: unknown) => page.history.pushState(state, "") };
}

type Click = { href?: string; button?: number; metaKey?: boolean; target?: string; download?: boolean };
function click(target: EventTarget, { href, button = 0, metaKey = false, target: frame = "", download = false }: Click) {
  const event = new Event("click", { cancelable: true, bubbles: true });
  const link = href === undefined ? null : { href, target: frame, hasAttribute: (name: string) => name === "download" && download };
  Object.defineProperties(event, { button: { value: button }, metaKey: { value: metaKey }, target: { value: { closest: () => link } } });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

let unsaved: boolean;
let stopped: WayOut[];
let made: ReturnType<typeof madeUpPage>;
let guard: ReturnType<typeof webLeaveGuard>;
let stop: () => void;

beforeEach(() => {
  unsaved = false;
  stopped = [];
  made = madeUpPage();
  guard = webLeaveGuard(() => made.page, () => made.back());
  stop = guard.watch({ unsaved: () => unsaved, stopped: (to) => stopped.push(to) });
});

const change = () => {
  unsaved = true;
  guard.arm();
};

describe("leaving by a link", () => {
  it("is stopped while something is unsaved, and says where the link leads", () => {
    change();
    assert.equal(click(made.target, { href: "https://site.test/me?add=1#top" }), true);
    assert.deepEqual(stopped, ["/me?add=1#top"]);
  });

  it("goes on when nothing is unsaved", () => {
    assert.equal(click(made.target, { href: "https://site.test/me" }), false);
    assert.deepEqual(stopped, []);
  });

  it("goes on when the page stays: a new tab, a download, another program, the page's own address, or no link at all", () => {
    change();
    for (const stays of [
      { href: "https://site.test/me", metaKey: true },
      { href: "https://site.test/me", button: 1 },
      { href: "https://site.test/me", target: "_blank" },
      { href: "https://site.test/me", download: true },
      { href: "mailto:someone@site.test" },
      { href: "https://elsewhere.test/me" },
      // The right site, but on its own this path would name another one.
      { href: "https://site.test//elsewhere.test/me" },
      { href: "https://site.test/settings/profile" },
      {},
    ]) assert.equal(click(made.target, stays), false, JSON.stringify(stays));
    assert.deepEqual(stopped, []);
  });
});

describe("leaving by Back", () => {
  it("stops at the first press while something is unsaved, still on the same page", () => {
    change();
    made.back();
    assert.deepEqual(stopped, [null]);
    assert.equal(made.at(), 1);
  });

  it("is one press, as ever, when nothing was changed", () => {
    made.back();
    assert.deepEqual(stopped, []);
    assert.equal(made.at(), 0);
  });

  it("is still one press once the change is saved: the extra step is passed over by itself", () => {
    change();
    unsaved = false;
    made.back();
    assert.deepEqual(stopped, []);
    assert.equal(made.at(), 0);
  });

  it("adds one step only, however many changes there are, and writes nothing in it but its marker", () => {
    change();
    guard.arm();
    assert.equal(made.at(), 2);
    assert.deepEqual(made.page.history.state, { unsaved: true });
  });

  it("does not take the closing of a sheet for leaving, and stops again after the member stays", () => {
    change();
    made.push({ sheet: true });
    made.back();
    assert.deepEqual(stopped, []);
    made.back();
    // The question opens as a sheet over the page, and closes when the member stays.
    made.push({ sheet: true });
    made.back();
    assert.deepEqual(stopped, [null]);
    guard.arm();
    made.back();
    assert.deepEqual(stopped, [null, null]);
  });

  it("tells the browser to leave the page where it is when that step comes off, and to go on as before for the rest", () => {
    change();
    assert.deepEqual(made.restoring, ["manual"]);
    assert.equal(made.page.history.scrollRestoration, "auto");
  });

  // The sheet hears of the step back first, and the screen may add its stop again before the guard hears of the same step.
  it("does not ask again when its stop is put back while the question is closing", () => {
    const early = madeUpPage();
    const asked: WayOut[] = [];
    let staying = false;
    const its = webLeaveGuard(() => early.page, () => early.back());
    early.target.addEventListener("popstate", () => void (staying && its.arm()));
    its.watch({ unsaved: () => true, stopped: (to) => asked.push(to) });
    its.arm();
    early.back();
    early.push({ sheet: true });
    staying = true;
    early.back();
    assert.deepEqual(asked, [null]);
  });

  it("passes over a step left behind by an earlier visit to the page", () => {
    change();
    stop();
    guard.watch({ unsaved: () => false, stopped: (to) => stopped.push(to) });
    made.back();
    assert.equal(made.at(), 0);
    assert.deepEqual(stopped, []);
  });
});

describe("closing or reloading the page", () => {
  const close = () => {
    const event = new Event("beforeunload", { cancelable: true });
    made.target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("has the browser ask, only while something is unsaved", () => {
    assert.equal(close(), false);
    change();
    assert.equal(close(), true);
  });

  it("is let go with everything else once the screen is gone", () => {
    change();
    stop();
    assert.equal(close(), false);
    assert.equal(click(made.target, { href: "https://site.test/me" }), false);
    made.back();
    assert.deepEqual(stopped, []);
    assert.equal(made.at(), 1);
  });

  it("holds nobody once it is told to let go, though something is unsaved: the session has ended", () => {
    change();
    guard.letGo();
    assert.equal(close(), false);
    assert.equal(click(made.target, { href: "https://site.test/me" }), false);
    made.back();
    assert.deepEqual(stopped, []);
  });
});
