import { copy } from "@/content/copy";
import { workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { memberRequestAllows } from "@/lib/member-request";
import { servePhotoImage, type ImageViewer } from "@/lib/photo-image";
import { getPhotoObject } from "@/lib/r2";

export async function GET(request: Request, context: { params: Promise<{ id: string; variant: string }> }) {
  const { id, variant } = await context.params;
  // A read of one picture, so it checks the session on this server instead of asking the sign-in service each time.
  const auth = await authedClient(request, { check: "local" });
  let viewer: ImageViewer | Response;
  if ("error" in auth) {
    viewer = auth.error;
  } else if (!memberRequestAllows(request, auth.userId)) {
    viewer = json({ error: copy.errors.signInRequired }, 401);
  } else {
    // The member's own client, so the database's rules decide who may see this photograph.
    viewer = {
      findPhoto: async (photoId) => {
        const { data, error } = await auth.client
          .from("photos")
          .select("display_key, thumb_key, master_key, updated_at")
          .eq("id", photoId)
          .maybeSingle();
        if (error) throw error;
        return data;
      },
    };
  }
  return servePhotoImage({ request, id, variant, viewer, read: (key) => getPhotoObject(workerEnv(), key) });
}
