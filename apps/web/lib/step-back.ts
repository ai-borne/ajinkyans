/**
 * One step back in the browser's history, which is how a sheet and the photo viewer close. The step takes a moment to arrive, and a
 * second one asked for meanwhile goes wrong: Safari makes one of the two, and Chrome takes both, which can leave the page. So a
 * step is asked for once, and whatever should follow waits for it. The web version is here; an app's own screens close in order.
 */
export function backStepper(page: () => EventTarget, back: () => void) {
  // What waits for the step on its way, or null when none is.
  let waiting: (() => void)[] | null = null;

  function stepBack(): void {
    if (waiting) return;
    waiting = [];
    const listening = new AbortController();
    const arrived = (event: Event) => {
      listening.abort();
      const next = waiting ?? [];
      waiting = null;
      // A page the member has left has nothing more to close.
      if (event.type === "popstate") for (const run of next) run();
    };
    for (const type of ["popstate", "pagehide"]) page().addEventListener(type, arrived, { signal: listening.signal });
    back();
  }

  /** Runs this once the step on its way has arrived. False, and nothing is run, when there is none. */
  function afterStepBack(run: () => void): boolean {
    if (!waiting) return false;
    waiting.push(run);
    return true;
  }

  return { stepBack, afterStepBack, steppingBack: () => waiting !== null };
}

export const { stepBack, afterStepBack, steppingBack } = backStepper(
  () => window,
  () => window.history.back(),
);
