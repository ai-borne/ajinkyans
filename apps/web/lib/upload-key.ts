// A photograph's upload key is made the first time it is sent and kept for every retry of that same photograph.
// The server saves a key once, so a retry of a photograph it already saved cannot create a second copy.
export function uploadKeyFor(store: Map<string, string>, photographId: string, make: () => string): string {
  const existing = store.get(photographId);
  if (existing) return existing;
  const key = make();
  store.set(photographId, key);
  return key;
}
