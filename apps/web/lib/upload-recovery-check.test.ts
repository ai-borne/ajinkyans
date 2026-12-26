import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { settle } from "../screen-test/fake-line.ts";
import { UploadFailure } from "./upload-failure.ts";
import { phone } from "./upload-recovery-fixtures.ts";

// A member who has added a great many photographs, in the middle of sending more.
describe("a check that a person is there", () => {
  const needsCheck = () => new UploadFailure("check", "why");

  it("holds everything until it is passed, asks for it once, and then sends each photograph with nothing lost", async () => {
    const { clock, recovery, asked, waited, gaveUp, send } = phone();
    const first = [send("a", needsCheck(), "saved"), send("b", needsCheck(), "saved")];
    const later = send("c", "saved");
    await clock.pass(3_600_000);
    assert.deepEqual([...first, later].map(({ tries, end }) => [tries, end]), [[1, ""], [1, ""], [0, ""]]);
    assert.equal(asked.times, 1);
    recovery.checked();
    await settle();
    assert.deepEqual([...first, later].map(({ tries, end }) => [tries, end]), [[2, "saved"], [2, "saved"], [1, "saved"]]);
    assert.deepEqual([asked.times, waited, gaveUp, clock.left()], [1, [], [], []]);
  });

  it("is not asked for again by a photograph that was sent before it was passed and refused after", async () => {
    const { recovery, asked, send } = phone();
    let refuse: (why: UploadFailure) => void = () => undefined;
    let tries = 0;
    const slow = recovery.send("slow", () => ((tries += 1) === 1 ? new Promise<void>((_, reject) => (refuse = reject)) : Promise.resolve()));
    send("a", needsCheck(), "saved");
    await settle();
    recovery.checked();
    refuse(needsCheck());
    await slow;
    assert.deepEqual([tries, asked.times], [2, 1]);
  });

  it("can be needed again later on", async () => {
    const { recovery, asked, send } = phone();
    const sent = send("a", needsCheck(), needsCheck(), "saved");
    for (const times of [1, 2]) {
      await settle();
      assert.equal(asked.times, times);
      recovery.checked();
    }
    await settle();
    assert.equal(sent.end, "saved");
  });

  it("still lets photographs be made ready, so that they are safe on the device meanwhile", async () => {
    const { recovery, send } = phone();
    send("a", needsCheck());
    await settle();
    await recovery.ready();
  });

  it("waits for the line too, and ends with the attempt when the member leaves", async () => {
    const { line, recovery, send } = phone();
    const sent = send("a", needsCheck(), "saved");
    await settle();
    line.goOffline();
    recovery.checked();
    await settle();
    assert.equal(sent.tries, 1);
    line.comeBack();
    await settle();
    assert.equal(sent.end, "saved");
    const left = send("b", needsCheck());
    await settle();
    recovery.stop();
    await settle();
    assert.deepEqual([left.tries, left.end], [1, "tryAgain"]);
  });
});
