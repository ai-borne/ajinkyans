import { deleteAccount } from "@/lib/account-delete";
import { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import { appleWasSwitchedOff } from "@/lib/apple-off";
import { serverJar } from "@/lib/apple-off-server";
import { workerEnv } from "@/lib/env";
import { endSession } from "@/lib/end-session";
import { authedClient, clientIp, createServiceClient } from "@/lib/http";
import { deletePhotoObjects } from "@/lib/r2";
import { verifyTurnstile } from "@/lib/turnstile";

// Deletes the signed-in member's own account. The steps and their order are in lib/account-delete.ts; this only hands
// it the real pieces. The service role is used here, on the server, for the one admin delete, and never sent anywhere.
export async function POST(request: Request) {
  const env = workerEnv();
  return deleteAccount(request, {
    session: async () => {
      const auth = await authedClient(request);
      return "error" in auth ? auth : { client: auth.client, userId: auth.userId, appleSubject: auth.appleSubject };
    },
    appleOff: async (userId) => appleWasSwitchedOff({ jar: await serverJar(request), secret: env.SUPABASE_SERVICE_ROLE_KEY ?? "", now: Date.now }, userId),
    human: (token) =>
      verifyTurnstile({
        token,
        action: DELETE_ACCOUNT_ACTION,
        secret: env.TURNSTILE_SECRET ?? "",
        hostnames: env.TURNSTILE_HOSTNAMES ?? "",
        remoteIp: clientIp(request),
      }),
    removeFiles: (keys) => deletePhotoObjects(env, keys),
    deleteUser: env.SUPABASE_SERVICE_ROLE_KEY ? (userId) => createServiceClient(env).auth.admin.deleteUser(userId) : null,
    // The sign-in user is already gone, so there are no other sessions of theirs to end.
    endSession: () => endSession("local"),
    // Progress tokens are signed with a key derived from the service role key (lib/account-delete-progress.ts), which
    // never leaves the server; without it there is no deleting at all.
    secret: env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    now: Date.now,
  });
}
