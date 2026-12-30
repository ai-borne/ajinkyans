import { hasArchiveAccess, readVouchingEnabled, uploadCheckSchema } from "@ajinkyans/core";
import type { CoreClient } from "@ajinkyans/core/client";
import { apiErrors } from "@/content/api";
import { reportServerError } from "./diagnostics-server";
import { readJson } from "./limited-body";
import { json } from "./responses";

// Everything the check needs from outside. The route gives it the real ones.
export type UploadCheckWorld = {
  session: () => Promise<{ client: Pick<CoreClient, "from" | "rpc">; userId: string } | { error: Response }>;
  human: (token: string) => Promise<boolean>;
  /** Starts this member's count of photographs again. Only the server may. */
  startAgain: (memberId: string) => PromiseLike<{ error: { code?: string } | null }>;
};

/**
 * Lets a member who has added a great many photographs go on, once Cloudflare says that a person is there. The member is always the
 * one who is signed in: a request cannot name another.
 */
export async function passUploadCheck(request: Request, world: UploadCheckWorld): Promise<Response> {
  const auth = await world.session();
  if ("error" in auth) return auth.error;
  const asked = await readJson(request, uploadCheckSchema);
  if (!asked.ok) return json({ error: apiErrors.checkNotPassed }, asked.status);
  const [{ data: profile }, flag] = await Promise.all([
    auth.client.from("profiles").select("status").eq("id", auth.userId).maybeSingle(),
    auth.client.rpc("vouching_enabled"),
  ]);
  if (!hasArchiveAccess(profile?.status, readVouchingEnabled(flag.error ? null : flag.data))) return json({ error: apiErrors.vouchRequired }, 403);
  if (!(await world.human(asked.data.token))) {
    reportServerError({ area: "upload", step: "botCheck", status: 403 });
    return json({ error: apiErrors.checkNotPassed }, 403);
  }
  const { error } = await world.startAgain(auth.userId);
  if (error) {
    reportServerError({ area: "upload", step: "botCheck", code: error.code });
    return json({ error: apiErrors.checkNotPassed }, 503);
  }
  return json({ ok: true });
}
