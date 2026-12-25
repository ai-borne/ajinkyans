import { mock } from "node:test";
import { fakeClock } from "../screen-test/fake-line.ts";
import { timersContract } from "../screen-test/timers-contract.ts";
import { webTimers } from "./timers-web.ts";

timersContract("the browser's", () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
  return { start: () => webTimers, pass: (ms) => mock.timers.tick(ms) };
});

timersContract("the made-up ones in the tests", () => {
  mock.timers.reset();
  const clock = fakeClock();
  return { start: () => clock.timers, pass: clock.pass };
});
