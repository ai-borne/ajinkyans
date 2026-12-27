import type { LiveBucket, VaultBucket } from "./photo-vault.ts";

// Test support: two buckets in memory that keep the rules the real ones do. Names come back sorted and a page at a time, a file's etag
// comes from what is in it, and the vault refuses to change or remove a file that is still locked.

const encoder = new TextEncoder();
export const etagOf = (words: string) => `etag-${words.length}-${words}`;

type Kept = { words: string; at: number; type?: string };

export function fakeBucket({ page = 1000, lockMs = 0 } = {}) {
  const files = new Map<string, Kept>();
  const clock = { now: Date.UTC(2026, 11, 28, 6) };
  const world = { failing: new Set<string>(), lists: 0, spoiled: new Set<string>(), beforePut: async () => undefined as void };
  const locked = (key: string) => files.has(key) && clock.now - files.get(key)!.at < lockMs;
  const refuse = () => Promise.reject(new Error("ObjectLockedByBucketPolicy"));
  const bucket: LiveBucket & VaultBucket & { delete: (key: string) => Promise<void> } = {
    async list({ prefix, cursor }) {
      world.lists += 1;
      const keys = [...files.keys()].filter((key) => key.startsWith(prefix)).sort();
      const from = Number(cursor ?? 0);
      const objects = keys.slice(from, from + page).map((key) => ({ key }));
      return from + page < keys.length ? { objects, truncated: true, cursor: String(from + page) } : { objects, truncated: false };
    },
    async get(key) {
      if (world.failing.has(key)) throw new Error("storage");
      const kept = files.get(key);
      if (!kept) return null;
      return { body: new Blob([encoder.encode(kept.words)]).stream(), etag: etagOf(kept.words), httpMetadata: { contentType: kept.type } };
    },
    async put(key, body, { httpMetadata }) {
      await world.beforePut();
      if (locked(key)) return refuse();
      const words = world.spoiled.has(key) ? "spoiled" : await new Response(body).text();
      files.set(key, { words, at: clock.now, type: httpMetadata?.contentType });
      return { etag: etagOf(words) };
    },
    async delete(key) {
      if (locked(key)) return refuse();
      files.delete(key);
    },
  };
  const add = (key: string, words = key) => void files.set(key, { words, at: clock.now, type: "image/jpeg" });
  return { bucket, files, clock, world, add };
}
