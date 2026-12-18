import { removePhoto } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { authedClient, json } from "@/lib/http";

// Removing a photograph is the database's call, through its one removal function, which holds the rule for who may
// (an admin, or the captain of the photograph's batch). A direct update is refused for everyone by the row rules.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const removed = await removePhoto(auth.client, id);
  if (!removed.ok) return json({ error: apiErrors.cannotRemove }, removed.reason === "refused" ? 403 : 400);
  return json({ ok: true });
}
