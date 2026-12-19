import type { CoreClient } from "@ajinkyans/core/client";

// The member's own session token for the app's /api routes, which check it again on the server. No session, no header.
export async function sessionHeaders(client: Pick<CoreClient, "auth">): Promise<{ authorization: string } | undefined> {
  const { data } = await client.auth.getSession();
  return data.session ? { authorization: `Bearer ${data.session.access_token}` } : undefined;
}
