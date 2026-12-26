import type { CoreClient } from "@ajinkyans/core/client";
import { noteSessionEnd } from "@/lib/member-fetch";
import { sendWithProgress } from "@/lib/send-with-progress";
import { refusedUpload } from "@/lib/upload-failure";
import { uploadFormData } from "@/lib/upload-form-data";
import type { UploadJob } from "@/lib/upload-jobs";
import { acceptedUploadDecision, readUploadReply } from "@/lib/upload-outcome";
import type { PreparedUpload } from "./prepare-upload";
import { uploaderHeaders } from "./session-headers";

// One try at sending one photograph. Each has the session of that moment, and all of a photograph's tries have the same key,
// words and post.
export async function sendPhoto({
  client,
  memberId,
  name,
  photo,
  job: { uploadKey, details, post },
  onProgress,
  signal,
}: {
  client: Pick<CoreClient, "auth">;
  /** Whose photograph it is. */
  memberId: string | null;
  name: string;
  photo: PreparedUpload;
  job: UploadJob;
  onProgress: (loaded: number) => void;
  signal: AbortSignal;
}) {
  const headers = await uploaderHeaders(client, memberId);
  const response = await sendWithProgress({
    url: "/api/v1/uploads",
    body: uploadFormData({ name, photo, details, uploadKey, post }),
    headers,
    onProgress,
    signal,
  });
  noteSessionEnd(response.status);
  const payload = readUploadReply(response.payload);
  const decision = acceptedUploadDecision(payload);
  if (!response.ok || !decision) throw refusedUpload(response.status, payload);
  return decision;
}
