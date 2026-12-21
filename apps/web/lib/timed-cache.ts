// Keeps one answer for a while: the first caller asks, everyone inside the window gets that same answer (callers who
// arrive while it is on its way share the question), and the next caller after the window asks again. A failure is
// passed on and not kept, so the next caller tries afresh.
export function cachedFor<T>(ms: number, load: () => Promise<T>, now: () => number = () => Date.now()): () => Promise<T> {
  let kept: { at: number; answer: Promise<T> } | null = null;
  return () => {
    const time = now();
    if (kept && time - kept.at < ms) return kept.answer;
    const answer = load();
    const entry = { at: time, answer };
    kept = entry;
    answer.catch(() => {
      if (kept === entry) kept = null;
    });
    return answer;
  };
}
