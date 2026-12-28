/** Cloudflare's own counter (cloudflare.config.ts). It counts for each of its locations apart, and nearly, not exactly. */
export type Limiter = { limit: (what: { key: string }) => Promise<{ success: boolean }> };

/** Whether there is room for one more. When it cannot be counted there is none: a fault here must not use up the month's reports. */
export async function hasRoom(limiter: Limiter | undefined, key: string | null): Promise<boolean> {
  if (!limiter || !key) return false;
  return limiter.limit({ key }).then(({ success }) => success, () => false);
}

/** Cloudflare's counters behind an alert: the one that says there were too many, and the one that lets each alert out once a minute. */
export type AlertCounters = { counter: Limiter | undefined; alerts: Limiter | undefined };

/** Whether this one is past what the counter allows and nobody has been told in this minute. What cannot be counted is no alert. */
export async function isUnusual({ counter, alerts }: AlertCounters, key: string, alert: string): Promise<boolean> {
  if (!counter) return false;
  const past = await counter.limit({ key }).then(({ success }) => !success, () => false);
  return past && hasRoom(alerts, alert);
}
