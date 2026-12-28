import { memberEdgePhotos } from "@/lib/edge-photos";
import { afterResponse, workerEnv } from "@/lib/env";
import { authedClient } from "@/lib/http";
import { servePhotoImage, type ImageViewer } from "@/lib/photo-image";
import { memberKeeping } from "@/lib/photo-keeping";
import { readPhotoLink, type LinkedPhoto } from "@/lib/photo-link";
import { notePhotoOpened } from "@/lib/photo-pace";
import { getPhotoObject } from "@/lib/r2";
import { signInRequired } from "@/lib/responses";

export async function GET(request: Request, context: { params: Promise<{ id: string; variant: string }> }) {
  const { id, variant } = await context.params;
  // A read of one picture, so it checks the session on this server instead of asking the sign-in service each time.
  const auth = await authedClient(request, { check: "local" });
  let viewer: ImageViewer | Response;
  let link: LinkedPhoto | null = null;
  if ("error" in auth) {
    viewer = auth.error;
  } else if (!auth.userId) {
    viewer = signInRequired();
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
    const { PHOTOGRAPHS_OPENED: counter, ALERTS: alerts } = workerEnv();
    afterResponse(notePhotoOpened({ counter, alerts }, auth.userId, variant));
    link = await readPhotoLink({ secret: workerEnv().PHOTO_LINK_SECRET, memberId: auth.userId, id, variant, url: request.url, now: Date.now() });
  }
  return servePhotoImage({ request, id, variant, viewer, read: (key) => getPhotoObject(workerEnv(), key), link, edge: memberEdgePhotos(afterResponse) });
}
