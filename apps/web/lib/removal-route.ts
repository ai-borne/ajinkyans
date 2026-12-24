import type { RemoveResult } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { authedClient, json } from "./http";

/**
 * A route that removes one thing by its id. Removing is the database's call, through its own removal function, which holds the
 * rule for who may and turns down an id that is not one. A direct update is refused for everyone by the row rules.
 */
export function removalRoute(remove: (client: CoreClient, id: string) => Promise<RemoveResult>, cannotRemove: string) {
  return async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
    const { id } = await context.params;
    const auth = await authedClient(request);
    if ("error" in auth) return auth.error;
    const removed = await remove(auth.client, id);
    if (!removed.ok) return json({ error: cannotRemove }, removed.reason === "refused" ? 403 : 400);
    return json({ ok: true });
  };
}
