import { acceptFamilyToken } from "./family-entry";
import { presentedGlanceHash } from "./glance-store";

export type GlanceTokenResult = { hash: string } | { notice: "replaced" | "limited" };

/** Returns the stored hash when the whole-archive link's token is current. The token itself is not returned or recorded. */
export async function acceptGlanceToken(request: Request, token: string): Promise<GlanceTokenResult | null> {
  const accepted = await acceptFamilyToken(request, token, presentedGlanceHash);
  if (!accepted || "hash" in accepted) return accepted;
  return { notice: accepted.refused === "limited" ? "limited" : "replaced" };
}
