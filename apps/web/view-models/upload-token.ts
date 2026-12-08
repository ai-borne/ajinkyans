export type TurnstileWidget = {
  execute: () => void;
  reset: () => void;
};

export function createTokenQueue(failed: string) {
  let widget: TurnstileWidget | null = null;
  let waiter: ((token: string) => void) | null = null;
  let chain: Promise<void> = Promise.resolve();
  let used = false;
  const ready: Array<() => void> = [];

  function onToken(value: string) {
    const pending = waiter;
    waiter = null;
    pending?.(value);
  }

  function onReady(next: TurnstileWidget) {
    widget = next;
    for (const resume of ready.splice(0)) resume();
  }

  function whenReady(): Promise<void> {
    if (widget) return Promise.resolve();
    return new Promise((resolve) => ready.push(resolve));
  }

  function nextToken(): Promise<string> {
    const run = chain.then(async () => {
      await whenReady();
      return await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          waiter = null;
          reject(new Error(failed));
        }, 20_000);
        if (!widget) {
          clearTimeout(timer);
          reject(new Error(failed));
          return;
        }
        if (used) widget.reset();
        used = true;
        waiter = (token) => {
          clearTimeout(timer);
          if (!token) reject(new Error(failed));
          else resolve(token);
        };
        widget.execute();
      });
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return { onToken, onReady, nextToken };
}
