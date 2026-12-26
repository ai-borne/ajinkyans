import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakeClock, fakeLine, settle } from "../screen-test/fake-line.ts";
import { UploadFailure } from "./upload-failure.ts";
import { RETRY_AFTER_MS, createRecovery } from "./upload-recovery.ts";

const dropped = () => new UploadFailure("tryAgain", "dropped");

function phone() {
  const [line, clock] = [fakeLine(), fakeClock()];
  const waited: string[] = [];
  const gaveUp: UploadFailure[] = [];
  const recovery = createRecovery({ connection: line.connection, timers: clock.timers, atOnce: 2, onWaiting: (id) => waited.push(id), onGaveUp: (why) => gaveUp.push(why) });
  /** Sends one photograph that goes the way the list says, a word for each try; the last word goes for every later one. */
  function send(id: string, ...tries: (UploadFailure | "saved")[]) {
    const sent = { tries: 0, end: "" };
    void recovery
      .send(id, async () => {
        const result = tries[Math.min(sent.tries, tries.length - 1)]!;
        sent.tries += 1;
        if (result !== "saved") throw result;
      })
      .then(
        () => (sent.end = "saved"),
        (error: UploadFailure) => (sent.end = error.kind),
      );
    return sent;
  }
  return { line, clock, recovery, waited, gaveUp, send };
}

describe("a photograph that does not get through", () => {
  it("is tried again after 2, 5, 15 and 60 seconds, and then left for the member's button", async () => {
    assert.deepEqual([...RETRY_AFTER_MS], [2000, 5000, 15_000, 60_000]);
    const { clock, waited, send } = phone();
    const sent = send("a", dropped());
    await settle();
    for (const [index, ms] of RETRY_AFTER_MS.entries()) {
      assert.equal(sent.tries, index + 1);
      await clock.pass(ms - 1);
      assert.equal(sent.tries, index + 1, "not a moment early");
      await clock.pass(1);
    }
    assert.deepEqual([sent.tries, sent.end], [5, "tryAgain"]);
    assert.deepEqual(waited, ["a", "a", "a", "a"], "each wait is told, so the screen can say so");
    assert.deepEqual(clock.left(), []);
  });

  it("stops trying the moment it is saved", async () => {
    const { clock, send } = phone();
    const sent = send("a", dropped(), "saved");
    await clock.pass(100_000);
    assert.deepEqual([sent.tries, sent.end], [2, "saved"]);
  });

  it("is never tried again by itself when it cannot work, and the others go on", async () => {
    const { clock, send } = phone();
    const bad = send("a", new UploadFailure("cannotWork", "why"));
    const good = send("b", "saved");
    await clock.pass(100_000);
    assert.deepEqual([bad.tries, bad.end, good.end], [1, "cannotWork", "saved"]);
  });
});

describe("a photograph that has used up its tries", () => {
  it("ends the others too when nothing got through meanwhile, so the button comes after one round and not after twenty", async () => {
    const { clock, recovery } = phone();
    // As the queue does it: two lanes, each with the next photograph once its last one is settled.
    let next = 0;
    const ends: string[] = [];
    for (const _lane of [1, 2]) {
      void (async () => {
        while (next < 20) {
          next += 1;
          await recovery.send(String(next), () => Promise.reject(dropped())).catch((error: UploadFailure) => ends.push(error.kind));
        }
      })();
    }
    await clock.pass(82_000);
    assert.deepEqual(ends, Array(20).fill("tryAgain"));
    assert.deepEqual(clock.left(), []);
  });

  it("leaves the others to go on when they do get through: the trouble is its own", async () => {
    const { clock, recovery, send } = phone();
    const bad = send("bad", dropped());
    let saved = 0;
    void (async () => {
      for (let index = 0; index < 20; index += 1) {
        await recovery.send(String(index), () => new Promise<void>((resolve) => void clock.timers.after(10_000, resolve)));
        saved += 1;
      }
    })();
    await clock.pass(300_000);
    assert.deepEqual([bad.tries, bad.end, saved], [5, "tryAgain", 20]);
  });
});

describe("a refusal that would meet every photograph", () => {
  for (const kind of ["wait", "signIn"] as const) {
    it(`(${kind}) stops the ones not sent yet, and the ones waiting to be tried again, so no bytes are wasted`, async () => {
      const { clock, recovery, send } = phone();
      const waiting = send("a", dropped());
      await settle();
      const refused = send("b", new UploadFailure(kind, "why"));
      await settle();
      const later = send("c", "saved");
      await settle();
      assert.deepEqual([waiting.end, refused.end, later.end], [kind, kind, kind]);
      assert.deepEqual([waiting.tries, refused.tries, later.tries], [1, 1, 0]);
      await assert.rejects(recovery.ready(), { kind });
      assert.deepEqual(clock.left(), []);
    });
  }
});

describe("a line that goes and comes back", () => {
  it("holds everything while the phone is offline, and sends it without being asked when it is back", async () => {
    const { line, clock, send } = phone();
    line.goOffline();
    const sent = ["a", "b", "c"].map((id) => send(id, "saved"));
    await clock.pass(3_600_000);
    assert.deepEqual(sent.map(({ tries }) => tries), [0, 0, 0]);
    line.comeBack();
    await settle();
    assert.deepEqual(sent.map(({ tries, end }) => `${tries} ${end}`), ["1 saved", "1 saved", "1 saved"]);
    assert.equal(line.watching(), 0);
  });

  it("does not use up a try for the one that was on its way when the line went", async () => {
    const { line, clock, recovery } = phone();
    let tries = 0;
    const sent = recovery.send("a", async () => {
      tries += 1;
      if (tries > 6) return "saved";
      line.goOffline();
      throw dropped();
    });
    for (let drop = 0; drop < 6; drop += 1) {
      await settle();
      line.comeBack();
    }
    assert.equal(await sent, "saved");
    assert.deepEqual(clock.left(), []);
  });

  it("does not sit out the rest of a wait once the line is back", async () => {
    const { line, clock, send } = phone();
    const sent = send("a", dropped(), dropped(), dropped(), dropped(), "saved");
    await clock.pass(2000 + 5000 + 15_000);
    assert.deepEqual([sent.tries, clock.left()], [4, [60_000]]);
    line.goOffline();
    await settle();
    assert.equal(sent.tries, 4);
    line.comeBack();
    await settle();
    assert.deepEqual([sent.tries, sent.end, clock.left()], [5, "saved", []]);
  });

  it("gets nothing ready while offline: the reader of a photograph's date may still have to be fetched", async () => {
    const { line, recovery } = phone();
    line.goOffline();
    let ready = false;
    void recovery.ready().then(() => (ready = true));
    await settle();
    assert.equal(ready, false);
    line.comeBack();
    await settle();
    assert.equal(ready, true);
  });
});

describe("how many go at once", () => {
  /** Sends five that never finish by themselves, and says how many are on their way. */
  function many(on: ReturnType<typeof phone>) {
    const ends: (() => void)[] = [];
    let going = 0;
    for (let index = 0; index < 5; index += 1) {
      void on.recovery.send(String(index), async () => {
        going += 1;
        await new Promise<void>((resolve) => ends.push(resolve));
        going -= 1;
      });
    }
    return { going: () => going, finishOne: () => ends.shift()!() };
  }

  it("is two on a good line and one on a slow one, and follows the line as it changes", async () => {
    const good = phone();
    const two = many(good);
    await settle();
    assert.equal(two.going(), 2);
    good.line.slowDown();
    two.finishOne();
    await settle();
    assert.equal(two.going(), 1);
    two.finishOne();
    await settle();
    assert.equal(two.going(), 1);

    const slow = phone();
    slow.line.slowDown();
    const one = many(slow);
    await settle();
    assert.equal(one.going(), 1);
  });

  it("is one after a photograph did not get through, because an iPhone cannot say that its line is slow", async () => {
    const on = phone();
    on.send("dropped", dropped(), "saved");
    await on.clock.pass(2000);
    const rest = many(on);
    await settle();
    assert.equal(rest.going(), 1);
  });

  it("lets another go while one waits to be tried again", async () => {
    const { line, send } = phone();
    line.slowDown();
    const waiting = send("a", dropped());
    const next = send("b", "saved");
    await settle();
    assert.deepEqual([waiting.tries, next.end], [1, "saved"]);
  });
});

describe("a member who leaves", () => {
  it("ends every wait, leaves no timer and nobody watching the line, and sends nothing more", async () => {
    const { line, clock, recovery, send } = phone();
    const waiting = send("a", dropped());
    await settle();
    line.goOffline();
    const held = send("b", "saved");
    await settle();
    recovery.stop();
    await settle();
    const later = send("c", "saved");
    line.comeBack();
    await clock.pass(100_000);
    assert.deepEqual([waiting.tries, held.tries, later.tries], [1, 0, 0]);
    assert.ok(waiting.end && held.end && later.end);
    assert.deepEqual([clock.left(), line.watching()], [[], 0]);
  });
});

describe("giving up on a photograph, which is reported (lib/diagnostics.ts)", () => {
  const allTries = RETRY_AFTER_MS.reduce((sum, ms) => sum + ms, 0);

  it("is told once, after the last try, with why it failed", async () => {
    const { clock, gaveUp, send } = phone();
    const why = dropped();
    send("a", why);
    await settle();
    assert.deepEqual(gaveUp, []);
    for (const ms of RETRY_AFTER_MS) await clock.pass(ms);
    assert.deepEqual(gaveUp, [why]);
  });

  it("is not told of what is no fault: one that got through, one refused, no line, and a member who left", async () => {
    const { line, clock, recovery, gaveUp, send } = phone();
    send("a", dropped(), "saved");
    send("b", new UploadFailure("cannotWork", "not a photograph"));
    await clock.pass(allTries);
    line.goOffline();
    send("c", dropped());
    await clock.pass(allTries);
    recovery.stop();
    await settle();
    assert.deepEqual(gaveUp, []);
  });
});
