import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { onSignedOut } from "./session-tabs.ts";
import { SIGNED_OUT_KEY, tellSignedOut } from "./tell-signed-out.ts";

// A browser tells every other tab of the site when something in the site's storage changes, and names it.
function otherTab() {
  const page = new EventTarget() as unknown as Window;
  const changed = (key: string) => void (page as unknown as EventTarget).dispatchEvent(Object.assign(new Event("storage"), { key }));
  return { page, changed };
}

describe("the app's open tabs", () => {
  it("hear that the member is signed out, nothing else, and nothing once they stop listening", () => {
    const { page, changed } = otherTab();
    let heard = 0;
    const stop = onSignedOut(() => void (heard += 1), page);
    changed("ajinkyans-theme");
    assert.equal(heard, 0);
    tellSignedOut({ setItem: changed });
    assert.equal(heard, 1);
    stop();
    tellSignedOut({ setItem: changed });
    assert.equal(heard, 1);
  });

  it("are told each time with a new note, which holds only the time", (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: 1000 });
    const notes: [string, string][] = [];
    tellSignedOut({ setItem: (...note) => void notes.push(note) });
    t.mock.timers.tick(1000);
    tellSignedOut({ setItem: (...note) => void notes.push(note) });
    assert.deepEqual(notes.map(([key, time]) => [key, Date.parse(time)]), [[SIGNED_OUT_KEY, 1000], [SIGNED_OUT_KEY, 2000]]);
  });

  it("go on as before where the device keeps nothing", () => {
    tellSignedOut(null);
    tellSignedOut({ setItem: () => { throw new Error("refused"); } });
  });
});
