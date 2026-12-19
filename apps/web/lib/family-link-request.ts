import { copy } from "@/content/copy";

/** The existing family-link routes: one makes (or returns) the whole-archive link, the admins' one replaces it. */
export const FAMILY_LINK_PATHS = { make: "/api/v1/glance", replace: "/api/v1/glance/rotate" } as const;

export type FamilyLinkAnswer = { url: string } | { error: string };

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

/**
 * Asks the server for the family link with the member's own session. The server makes and checks the link and decides
 * who may ask; this only passes on its answer: the link, the server's own sentence when it refuses, or ours otherwise.
 */
export async function requestFamilyLink(kind: keyof typeof FAMILY_LINK_PATHS, fetcher: Fetch = fetch): Promise<FamilyLinkAnswer> {
  try {
    const response = await fetcher(FAMILY_LINK_PATHS[kind], {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const body = (await response.json()) as { url?: unknown; error?: unknown };
    if (response.ok && typeof body.url === "string") return { url: body.url };
    return { error: typeof body.error === "string" ? body.error : copy.glance.failed };
  } catch {
    return { error: copy.glance.failed };
  }
}
