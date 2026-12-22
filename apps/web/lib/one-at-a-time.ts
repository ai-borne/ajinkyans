// Wraps a task so that calls to it run one after another, in the order they were made. A call that fails is reported to
// whoever made it and does not stop the ones behind it.
export function oneAtATime<Input, Output>(task: (input: Input) => Promise<Output>): (input: Input) => Promise<Output> {
  let last: Promise<unknown> = Promise.resolve();
  return (input) => {
    const next = last.then(() => task(input));
    last = next.catch(() => undefined);
    return next;
  };
}
