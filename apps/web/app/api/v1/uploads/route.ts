import { workerEnv, siteUrl } from "@/lib/env";
import { authedClient, clientIp } from "@/lib/http";
import { markPhotoModeration } from "@/lib/mark-moderation";
import { clefScorer } from "@/lib/moderate-photo";
import { deletePhotoObjects, putPhotoObject } from "@/lib/r2";
import { tagEmailService } from "@/lib/tag-email-service";
import { deliverTagEmails } from "@/lib/tags";
import { verifyTurnstile } from "@/lib/turnstile";
import { uploadPhoto } from "@/lib/upload-photo";

// The steps are in lib/upload-photo.ts. This only hands them the real services.
export async function POST(request: Request) {
  const env = workerEnv();
  return uploadPhoto(request, {
    session: () => authedClient(request),
    human: (token) =>
      verifyTurnstile({
        token,
        action: "upload",
        secret: env.TURNSTILE_SECRET ?? "",
        hostnames: env.TURNSTILE_HOSTNAMES ?? "",
        remoteIp: clientIp(request),
      }),
    store: {
      put: (key, bytes) => putPhotoObject(env, key, bytes),
      remove: (keys) => deletePhotoObjects(env, keys),
    },
    sendTagEmails: (photoId, taggerId) =>
      deliverTagEmails(tagEmailService(env), env, { photoId, taggerId, site: siteUrl(request, env) }),
    scorer: clefScorer(env.AI),
    mark: (photoId, status) => markPhotoModeration(env, photoId, status),
  });
}
