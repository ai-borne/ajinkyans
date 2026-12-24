import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { backStepper } from "./step-back.ts";

// A made-up browser: a step back arrives only when a test says so, as in a real one.
function browser() {
  const page = new EventTarget();
  let backs = 0;
  const stepper = backStepper(() => page, () => void (backs += 1));
  return { ...stepper, backs: () => backs, arrives: () => page.dispatchEvent(new Event("popstate")), leaves: () => page.dispatchEvent(new Event("pagehide")) };
}

describe("one step back", () => {
  it("is asked for once until it has arrived, however often it is wanted: Safari would make one of two, and Chrome leave the page", () => {
    const { stepBack, backs, arrives } = browser();
    stepBack();
    stepBack();
    assert.equal(backs(), 1);
    arrives();
    stepBack();
    assert.equal(backs(), 2);
  });

  it("lets what comes after it wait for it, which may be another step back", () => {
    const { stepBack, afterStepBack, backs, arrives } = browser();
    stepBack();
    assert.equal(afterStepBack(stepBack), true);
    assert.equal(backs(), 1);
    arrives();
    assert.equal(backs(), 2);
    arrives();
    assert.equal(backs(), 2);
  });

  it("has nothing to wait for when no step is on its way, and says so", () => {
    const { afterStepBack, steppingBack } = browser();
    assert.equal(steppingBack(), false);
    assert.equal(afterStepBack(() => assert.fail("nothing was on its way")), false);
  });

  it("forgets the step, and what was waiting for it, when the member leaves the page: a page brought back starts afresh", () => {
    const { stepBack, afterStepBack, steppingBack, leaves, arrives } = browser();
    stepBack();
    afterStepBack(() => assert.fail("the page was left"));
    leaves();
    assert.equal(steppingBack(), false);
    arrives();
  });
});
