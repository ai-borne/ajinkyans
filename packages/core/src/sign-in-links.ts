import type { SignInProvider } from "./constants";
import type { CoreClient } from "./queries";

/** What asking came to. `code` is the database's own, for the report of a failure. */
export type AskResult = { ok: true } | { ok: false; code?: string };

/**
 * Notes in the database that the signed-in member is about to connect this sign-in (ask_sign_in_link). Without it the database
 * refuses a second sign-in for an account, so nobody can join one from outside. It counts for SIGN_IN_LINK_MINUTES, once.
 */
export async function askSignInLink(client: Pick<CoreClient, "rpc">, provider: SignInProvider): Promise<AskResult> {
  try {
    const { error } = await client.rpc("ask_sign_in_link", { p_provider: provider });
    return error ? { ok: false, code: error.code } : { ok: true };
  } catch {
    return { ok: false };
  }
}
