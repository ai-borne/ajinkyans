export type Kept<T> = { at: number; value: T };

/** A second memory behind this worker's own, shared with other workers. Null when it has nothing it can vouch for. */
export type SharedMemory<T> = { read: () => Promise<Kept<T> | null>; write: (kept: Kept<T>) => Promise<void> };

type Options<T> = {
  now?: () => number;
  shared?: SharedMemory<T>;
  // Given the work to finish after the answer has gone, or after the caller who started it has left.
  background?: (work: Promise<unknown>) => void;
};

// When the answer in hand was first asked for.
type Asked = { at: number };

const nothing = () => null;

// Keeps one answer for a while: the first caller asks, everyone inside the window gets that same answer (callers who
// arrive while it is on its way share the question), and the next caller after the window asks again. A failure is
// passed on and not kept, so the next caller tries afresh. With a shared memory, the first caller looks there before
// asking. An answer's age counts from when it was first asked for, so it never outlives the window in either memory.
export function cachedFor<T>(
  ms: number,
  load: () => Promise<T>,
  { now = () => Date.now(), shared, background = () => undefined }: Options<T> = {},
): () => Promise<T> {
  let kept: { asked: Asked; answer: Promise<T> } | null = null;

  async function find(asked: Asked): Promise<T> {
    const time = asked.at;
    const found = shared ? await shared.read().catch(nothing) : null;
    if (found && found.at <= time && time - found.at < ms) {
      asked.at = found.at;
      return found.value;
    }
    const value = await load();
    if (shared) background(shared.write({ at: time, value }).catch(nothing));
    return value;
  }

  return () => {
    const time = now();
    if (kept && time - kept.asked.at < ms) return kept.answer;
    const asked = { at: time };
    const answer = find(asked);
    kept = { asked, answer };
    background(
      answer.catch(() => {
        if (kept?.asked === asked) kept = null;
      }),
    );
    return answer;
  };
}
