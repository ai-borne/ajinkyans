import { apiErrors } from "@/content/api";
import { authedClient, json } from "@/lib/http";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const { data, error } = await auth.client
    .from("photos")
    .update({ deleted_at: new Date().toISOString(), deleted_by: auth.userId })
    .eq("id", id)
    .select("id");
  if (error) return json({ error: apiErrors.cannotRemove }, 400);
  if (!data?.length) return json({ error: apiErrors.cannotRemove }, 403);
  return json({ ok: true });
}
