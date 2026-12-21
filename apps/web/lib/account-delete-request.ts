import { copy } from "@/content/copy";

/** The server's one address for deleting the signed-in member's own account, and where the browser goes after. */
export const ACCOUNT_DELETE_PATH = "/api/v1/account/delete";
export const AFTER_ACCOUNT_DELETE_PATH = "/";

/** The Turnstile action the sheet asks for and the route checks, so a token made for another form is refused. */
export const DELETE_ACCOUNT_ACTION = "delete_account";

export type AccountDeletionAnswer = { ok: true } | { error: string };

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

/**
 * Asks the server to delete the member's account, with their own session cookie. Only the typed school number and the
 * Turnstile token are sent: the server finds the member, their photographs and their files itself.
 */
export async function requestAccountDeletion(
  input: { schoolNumber: string; turnstileToken: string },
  fetcher: Fetch = fetch,
): Promise<AccountDeletionAnswer> {
  try {
    const response = await fetcher(ACCOUNT_DELETE_PATH, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ schoolNumber: input.schoolNumber, turnstileToken: input.turnstileToken }),
    });
    const body = (await response.json().catch(() => null)) as { ok?: unknown; error?: unknown } | null;
    if (response.ok && body?.ok === true) return { ok: true };
    return { error: typeof body?.error === "string" ? body.error : copy.settings.deleteAccount.failed };
  } catch {
    return { error: copy.settings.deleteAccount.failed };
  }
}
