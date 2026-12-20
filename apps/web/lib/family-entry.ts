import { GLANCE_GUESS_LIMIT, GLANCE_GUESS_WINDOW_MS, hashIp } from "@ajinkyans/core";
import { workerEnv } from "./env";
import { familyService, type FamilyDb } from "./family-service";
import { assessGlanceGuess, recentGlanceFailures } from "./glance-rate";
import { clientIp } from "./http";

async function guessRows(service: FamilyDb, clientHash: string, now: number) {
  const since = new Date(now - GLANCE_GUESS_WINDOW_MS).toISOString();
  const { data } = await service
    .from("glance_guesses")
    .select("client_hash, created_at")
    .eq("client_hash", clientHash)
    .gte("created_at", since);
  return (data ?? []).map((row) => ({ clientHash: row.client_hash, at: new Date(row.created_at).getTime() }));
}

export type FamilyTokenResult = { hash: string } | { refused: "wrong" | "limited" };

/**
 * Checks a family link's token as a visitor opens it, for both kinds of family link. Wrong guesses are counted per hashed
 * address in glance_guesses, and after too many the token is not even looked at. `present` finds the live link's hash
 * for a token, or nothing. The token itself is never returned, stored or recorded; only its hash goes into the cookie.
 */
export async function acceptFamilyToken(
  request: Request,
  token: string,
  present: (service: FamilyDb, token: string) => Promise<string | null>,
): Promise<FamilyTokenResult | null> {
  const salt = workerEnv().IP_HASH_SALT;
  const service = familyService();
  if (!service || !salt) return null;
  const now = Date.now();
  const clientHash = await hashIp(clientIp(request), salt);
  const since = new Date(now - GLANCE_GUESS_WINDOW_MS).toISOString();
  await service.from("glance_guesses").delete().eq("client_hash", clientHash).lt("created_at", since);
  const recent = recentGlanceFailures(await guessRows(service, clientHash, now), clientHash, now);
  const hash = recent >= GLANCE_GUESS_LIMIT ? null : await present(service, token);
  const decision = assessGlanceGuess({ token, recentFailures: recent, matches: hash != null });
  if (!decision.ok) {
    await service.from("glance_guesses").insert({ client_hash: clientHash });
    return { refused: decision.status === 429 ? "limited" : "wrong" };
  }
  return hash ? { hash } : { refused: "wrong" };
}
