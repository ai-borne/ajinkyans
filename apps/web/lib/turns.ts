/** Lets only so many pieces of work run at once, in the order they were asked for. The number is asked again before each one. */
export function turns(atOnce: () => number) {
  const waiting: (() => void)[] = [];
  let going = 0;
  function begin() {
    while (waiting.length > 0 && going < atOnce()) {
      going += 1;
      waiting.shift()!();
    }
  }
  return async <Result>(work: () => Promise<Result>): Promise<Result> => {
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
      begin();
    });
    try {
      return await work();
    } finally {
      going -= 1;
      begin();
    }
  };
}
