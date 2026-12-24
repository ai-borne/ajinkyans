import { copy } from "@/content/copy";
import { memberEdgePhotos } from "@/lib/edge-photos";
import { afterResponse, workerEnv } from "@/lib/env";
import { authedClient, json } from "@/lib/http";
import { servePhotoImage, type ImageViewer } from "@/lib/photo-image";
import { memberKeeping } from "@/lib/photo-keeping";
import { readPhotoLink, type LinkedPhoto } from "@/lib/photo-link";
import { getPhotoObject } from "@/lib/r2";

export async function GET(request: Request, context: { params: Promise<{ id: string; variant: string }> }) {
  const { id, variant } = await context.params;
  // A read of one picture, so it checks the session on this server instead of asking the sign-in service each time.
  const auth = await authedClient(request, { check: "local" });
  let viewer: ImageViewer | Response;
  let link: LinkedPhoto | null = null;
  if ("error" in auth) {
    viewer = auth.error;
  } else if (!auth.userId) {
    viewer = json({ error: copy.errors.signInRequired }, 401);
  } else {
    // The member's own client, so the database's rules decide who may see this photograph.
    viewer = {
      findPhoto: async (photoId) => {
        const { data, error } = await auth.client
          .from("photos")
          .select("display_key, thumb_key, master_key, updated_at, uploader_id")
          .eq("id", photoId)
          .maybeSingle();
        if (error) throw error;
        return data;
      },
      keeping: memberKeeping(auth.userId),
    };
    link = await readPhotoLink({ secret: workerEnv().PHOTO_LINK_SECRET, memberId: auth.userId, id, variant, url: request.url, now: Date.now() });
  }
  return servePhotoImage({ request, id, variant, viewer, read: (key) => getPhotoObject(workerEnv(), key), link, edge: memberEdgePhotos(afterResponse) });
}
