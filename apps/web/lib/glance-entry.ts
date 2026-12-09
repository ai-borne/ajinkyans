import { GLANCE_GUESS_WINDOW_MS, hashIp } from "@ajinkyans/core";
import { clientIp } from "./http";
import { workerEnv } from "./env";
import { assessGlanceGuess, recentGlanceFailures } from "./glance-rate";
import { glanceService, presentedGlanceHash, type GlanceDb } from "./glance-store";

async function guessRows(service: GlanceDb, clientHash: string, now: number) {
  const since = new Date(now - GLANCE_GUESS_WINDOW_MS).toISOString();
  const { data } = await service
    .from("glance_guesses")
    .select("client_hash, created_at")
    .eq("client_hash", clientHash)
    .gte("created_at", since);
  return (data ?? []).map((row) => ({ clientHash: row.client_hash, at: new Date(row.created_at).getTime() }));
}

/** Returns the stored hash when the token is current. The token itself is not returned or recorded. */
export async function acceptGlanceToken(request: Request, token: string): Promise<string | null> {
  const env = workerEnv();
  const service = glanceService();
  if (!service || !env.IP_HASH_SALT) return null;
  const now = Date.now();
  const clientHash = await hashIp(clientIp(request), env.IP_HASH_SALT);
  const since = new Date(now - GLANCE_GUESS_WINDOW_MS).toISOString();
  await service.from("glance_guesses").delete().eq("client_hash", clientHash).lt("created_at", since);
  const recent = recentGlanceFailures(await guessRows(service, clientHash, now), clientHash, now);
  const hash = await presentedGlanceHash(service, token);
  const decision = assessGlanceGuess({ token, recentFailures: recent, matches: hash != null });
  if (!decision.ok) {
    await service.from("glance_guesses").insert({ client_hash: clientHash });
    return null;
  }
  return hash;
}
