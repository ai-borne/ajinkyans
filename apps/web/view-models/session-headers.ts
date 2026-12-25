import type { CoreClient } from "@ajinkyans/core/client";
import { copy } from "@/content/copy";
import { UploadFailure } from "@/lib/upload-failure";

type Client = Pick<CoreClient, "auth">;

async function currentSession(client: Client) {
  const { data } = await client.auth.getSession();
  return data.session;
}
const headers = (session: { access_token: string } | null) => (session ? { authorization: `Bearer ${session.access_token}` } : undefined);

// The member's own session token for the app's /api routes, which check it again on the server. No session, no header.
export async function sessionHeaders(client: Client): Promise<{ authorization: string } | undefined> {
  return headers(await currentSession(client));
}

/**
 * The same for a photograph, which may have waited since another visit: only ever the session of the member who added it. Somebody else
 * may have signed in since, in another tab. The photograph is then not sent at all.
 */
export async function uploaderHeaders(client: Client, memberId: string | null): Promise<{ authorization: string } | undefined> {
  const session = await currentSession(client);
  if (session && memberId && session.user.id !== memberId) throw new UploadFailure("signIn", copy.upload.signedOut);
  return headers(session);
}
