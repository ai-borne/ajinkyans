import { copy } from "@/content/copy";
import { memberFetch } from "./member-fetch";

/** The server's one address for deleting the signed-in member's own account, and where the browser goes after. */
export const ACCOUNT_DELETE_PATH = "/api/v1/account/delete";
export const AFTER_ACCOUNT_DELETE_PATH = "/";

/** The Turnstile action the sheet asks for and the route checks, so a token made for another form is refused. */
export const DELETE_ACCOUNT_ACTION = "delete_account";

/** Asks the server for Apple's address, where the member confirms so that Apple's sign-in can be switched off. */
export const APPLE_OFF_PATH = "/api/v1/account/apple";

export async function requestAppleOff(fetcher: Fetch = memberFetch): Promise<{ address: string } | { error: string }> {
  const { unavailable } = copy.settings.deleteAccount.apple;
  try {
    const response = await fetcher(APPLE_OFF_PATH, { method: "POST", credentials: "same-origin" });
    const reply = (await response.json().catch(() => null)) as { address?: unknown } | null;
    return response.ok && typeof reply?.address === "string" ? { address: reply.address } : { error: unavailable };
  } catch {
    return { error: unavailable };
  }
}

/** What the server says is still to do first: Apple's sign-in is to be switched off. */
export const APPLE_FIRST = "apple";

export type AccountDeletionAnswer = { ok: true } | { error: string; appleFirst?: true };

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;
type Reply = { ok?: unknown; error?: unknown; progress?: unknown; remaining?: unknown; needs?: unknown } | null;

// The server deletes in rounds (lib/account-delete.ts). If the photographs left stop going down this many rounds in a
// row, something is wrong, so the browser stops asking instead of asking for ever. (One round may legitimately not go
// down: the server starts again when a photograph was added behind where it had got to.)
const MOST_STALLED_ROUNDS = 2;

async function post(fetcher: Fetch, body: Record<string, string | true>): Promise<{ status: number; reply: Reply }> {
  const response = await fetcher(ACCOUNT_DELETE_PATH, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, reply: (await response.json().catch(() => null)) as Reply };
}

const isLeft = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;

/**
 * Asks the server to delete the member's account, with their own session cookie, following its rounds: the first sends
 * the typed school number and the Turnstile token; each later one sends the number and the token the server gave back,
 * until the server says the account is gone or refuses. `withoutApple` is a member who can no longer use their Apple account. Only those are ever sent: the server finds the member, their
 * photographs and their files itself. `onProgress` hears how many photographs are left after each round.
 */
export async function requestAccountDeletion(
  input: { schoolNumber: string; turnstileToken: string; withoutApple?: boolean },
  { fetcher = memberFetch, onProgress }: { fetcher?: Fetch; onProgress?: (remaining: number) => void } = {},
): Promise<AccountDeletionAnswer> {
  let body: Record<string, string | true> = { schoolNumber: input.schoolNumber, turnstileToken: input.turnstileToken, ...(input.withoutApple && { withoutApple: true }) };
  let rounds = 0;
  let left = Number.POSITIVE_INFINITY;
  let stalled = 0;
  for (;;) {
    const failed = rounds === 0 ? copy.settings.deleteAccount.failed : copy.settings.deleteAccount.stopped;
    try {
      const { status, reply } = await post(fetcher, body);
      if (status === 200 && reply?.ok === true) return { ok: true };
      if (reply?.needs === APPLE_FIRST && typeof reply.error === "string") return { error: reply.error, appleFirst: true };
      if (status !== 202) return { error: typeof reply?.error === "string" ? reply.error : failed };
      if (typeof reply?.progress !== "string" || !isLeft(reply.remaining)) return { error: failed };
      stalled = reply.remaining < left ? 0 : stalled + 1;
      if (stalled >= MOST_STALLED_ROUNDS) return { error: copy.settings.deleteAccount.stopped };
      left = reply.remaining;
      onProgress?.(left);
      body = { schoolNumber: input.schoolNumber, progress: reply.progress };
      rounds += 1;
    } catch {
      return { error: failed };
    }
  }
}
