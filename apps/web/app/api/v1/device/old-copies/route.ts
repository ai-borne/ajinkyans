import { clearedCacheResponse } from "@/lib/signed-out-response";

// Asks the caller's own browser to empty its cache (lib/old-copies.ts). It reads nothing and says nothing about anyone, so it
// needs no sign-in: it is also asked on the home page, after a sign-out.
export async function POST() {
  return clearedCacheResponse();
}
