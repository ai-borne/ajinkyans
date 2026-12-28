import { copy } from "@/content/copy";

export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "X-Robots-Tag": "noindex, noimageindex, noarchive",
      "Cache-Control": "private, no-store",
    },
  });
}

/** Nobody is signed in, or no longer. The phone wipes what it keeps at this answer (lib/member-fetch.ts), so it is given for nothing else. */
export const signInRequired = () => json({ error: copy.errors.signInRequired }, 401);
