/** Cloudflare's own counter (cloudflare.config.ts). It counts for each of its locations apart, and nearly, not exactly. */
export type Limiter = { limit: (what: { key: string }) => Promise<{ success: boolean }> };

/** Whether there is room for one more. When it cannot be counted there is none: a fault here must not use up the month's reports. */
export async function hasRoom(limiter: Limiter | undefined, key: string | null): Promise<boolean> {
  if (!limiter || !key) return false;
  return limiter.limit({ key }).then(({ success }) => success, () => false);
}
