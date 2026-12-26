import { fakeClock, fakeLine } from "../screen-test/fake-line.ts";
import type { UploadFailure } from "./upload-failure.ts";
import { createRecovery } from "./upload-recovery.ts";

/** A phone sending photographs, with a line and a clock the test moves. Shared by the tests of lib/upload-recovery.ts. */
export function phone() {
  const [line, clock] = [fakeLine(), fakeClock()];
  const waited: string[] = [];
  const gaveUp: UploadFailure[] = [];
  const asked = { times: 0 };
  const recovery = createRecovery({
    connection: line.connection, timers: clock.timers, atOnce: 2,
    onWaiting: (id) => waited.push(id), onGaveUp: (why) => gaveUp.push(why), onCheck: () => void (asked.times += 1),
  });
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
  return { line, clock, recovery, waited, gaveUp, asked, send };
}
