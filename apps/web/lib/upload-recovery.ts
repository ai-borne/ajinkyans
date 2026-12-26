import { copy } from "@/content/copy";
import type { DeviceConnection } from "./connection";
import type { Timers } from "./timers";
import { turns } from "./turns";
import { UploadFailure, asUploadFailure } from "./upload-failure";

/** How long a photograph that did not get through waits before each try. After the last one the member is given a button. */
export const RETRY_AFTER_MS = [2_000, 5_000, 15_000, 60_000] as const;

/**
 * Gets a member's photographs through a bad line: it holds them while the phone is offline, sends one that was dropped again, and
 * stops the rest when the answer would be the same for all. It knows nothing of how a photograph is sent. One is made for each
 * press of the button, and the same photograph keeps its keys from try to try, so the server saves it once.
 */
export function createRecovery({
  connection,
  timers,
  atOnce,
  onWaiting,
  onGaveUp,
  onCheck,
}: {
  connection: DeviceConnection;
  timers: Timers;
  /** How many photographs may be on their way together on a good line. */
  atOnce: number;
  /** A photograph waits to be tried again. */
  onWaiting: (id: string) => void;
  /** A photograph was tried as often as it may be, on a line that was there. */
  onGaveUp: (why: UploadFailure) => void;
  /** Nothing more goes until the member has shown that a person is there. `checked` says that they have. */
  onCheck: () => void;
}) {
  // Why nothing more is sent. Every wait there is ends with it.
  let over: UploadFailure | null = null;
  const waits = new Set<(why: UploadFailure) => void>();
  // An iPhone cannot say that its line is slow, but a photograph that did not get through does.
  let struggled = false;
  let arrived = 0;
  // Whether everything waits for the member's check, who is to hear that it was passed, and how many were passed so far.
  let held = false;
  const passes = new Set<() => void>();
  let passed = 0;
  const turn = turns(() => (struggled || connection.now().slow ? 1 : atOnce));

  function end(why: UploadFailure) {
    over ??= why;
    for (const giveUp of [...waits]) giveUp(over);
  }

  /** Waits until `done` is called, or nothing more is to be sent. `start` gives back how to stop waiting. */
  function wait(start: (done: () => void) => () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (settle: () => void) => {
        stopWaiting();
        waits.delete(giveUp);
        settle();
      };
      const giveUp = (why: UploadFailure) => finish(() => reject(why));
      const stopWaiting = start(() => finish(resolve));
      waits.add(giveUp);
    });
  }

  const watchForLine = (back: () => void) =>
    connection.watch(() => {
      if (!connection.now().offline) back();
    });

  /** Goes on at once if there is a line, and when it is back if there is not. */
  async function ready(): Promise<void> {
    if (over) throw over;
    if (connection.now().offline) await wait(watchForLine);
  }

  // Before the next photograph gets its turn, or it would be sent only to be refused as well. One that was sent before a check was
  // passed, and refused after, only has to go again.
  const heldBy = (passedBefore: number) => (error: unknown): never => {
    if (asUploadFailure(error).kind === "check" && passed === passedBefore && !held && !over) {
      held = true;
      onCheck();
    }
    throw error;
  };

  function checked() {
    held = false;
    passed += 1;
    for (const goOn of [...passes]) goOn();
  }

  const watchForPass = (goOn: () => void) => {
    passes.add(goOn);
    return () => void passes.delete(goOn);
  };

  // A line that comes back is a better reason to try than the time that was set.
  const pause = (ms: number) =>
    wait((done) => {
      const callOff = timers.after(ms, done);
      const stopWatching = watchForLine(done);
      return () => {
        callOff();
        stopWatching();
      };
    });

  async function send<Result>(id: string, once: () => Promise<Result>): Promise<Result> {
    let tries = 0;
    let arrivedBefore = arrived;
    for (;;) {
      try {
        const result = await turn(async () => {
          while (held && !over) await wait(watchForPass);
          await ready();
          return await once().catch(heldBy(passed));
        });
        arrived += 1;
        return result;
      } catch (error) {
        const failure = asUploadFailure(error);
        if (failure.kind === "wait" || failure.kind === "signIn") end(failure);
        if (over) throw failure;
        if (failure.kind === "check") continue;
        if (failure.kind !== "tryAgain") throw failure;
        struggled = true;
        if (connection.now().offline) {
          // The line went. That is no fault of this try, so they are counted afresh when it is back.
          tries = 0;
          continue;
        }
        if (tries === 0) arrivedBefore = arrived;
        const ms = RETRY_AFTER_MS[tries];
        if (ms === undefined) {
          onGaveUp(failure);
          // If nothing else got through in all that time either, the others need not find out one by one.
          if (arrived === arrivedBefore) end(failure);
          throw failure;
        }
        tries += 1;
        onWaiting(id);
        await pause(ms);
      }
    }
  }

  return {
    ready,
    send,
    checked,
    /** Why nothing more is sent, or null while there may be. */
    over: () => over,
    /** The member has left, or the last photograph is settled. */
    stop: () => end(new UploadFailure("tryAgain", copy.upload.failed)),
  };
}

export type Recovery = ReturnType<typeof createRecovery>;
