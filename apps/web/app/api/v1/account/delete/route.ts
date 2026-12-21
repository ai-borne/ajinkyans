import { cookies } from "next/headers";
import { deleteAccount } from "@/lib/account-delete";
import { DELETE_ACCOUNT_ACTION } from "@/lib/account-delete-request";
import { workerEnv } from "@/lib/env";
import { authedClient, clientIp, createServiceClient, createSupabaseServer } from "@/lib/http";
import { deletePhotoObjects } from "@/lib/r2";
import { verifyTurnstile } from "@/lib/turnstile";

// Supabase keeps a browser's session in cookies named sb-<project>-auth-token (split into .0, .1 when long).
const SESSION_COOKIE = /^sb-/;

// Ends the session on this server and in the browser. The sign-in user is already gone, so the sign-out call may be
// refused; the session cookies are removed either way.
async function endSession() {
  const supabase = await createSupabaseServer();
  await supabase?.auth.signOut({ scope: "local" }).catch(() => undefined);
  const store = await cookies();
  for (const cookie of store.getAll()) if (SESSION_COOKIE.test(cookie.name)) store.delete(cookie.name);
}

// Deletes the signed-in member's own account. The steps and their order are in lib/account-delete.ts; this only hands
// it the real pieces. The service role is used here, on the server, for the one admin delete, and never sent anywhere.
export async function POST(request: Request) {
  const env = workerEnv();
  return deleteAccount(request, {
    session: async () => {
      const auth = await authedClient(request);
      return "error" in auth ? auth : { client: auth.client, userId: auth.userId };
    },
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
    endSession,
    // Progress tokens are signed with a key derived from the service role key (lib/account-delete-progress.ts), which
    // never leaves the server; without it there is no deleting at all.
    secret: env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    now: Date.now,
  });
}
