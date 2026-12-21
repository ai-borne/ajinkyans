import { fetchDeletionPreview, isLastAdminRefusal } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { ownPhotoIds, ownSchoolNumber, type MemberClient } from "./account-member";
import { photoFileKeys } from "./r2";
import { json } from "./responses";

// The pieces the delete route joins: the member's own session, Turnstile, storage, the sign-in service's admin delete
// (null when the server has no service role) and the end of the session. The route hands in the real ones.
export type AccountDeletionWorld = {
  session: () => Promise<{ client: MemberClient; userId: string } | { error: Response }>;
  human: (token: unknown) => Promise<boolean>;
  removeFiles: (keys: string[]) => Promise<void>;
  deleteUser: ((userId: string) => Promise<{ error: unknown }>) | null;
  endSession: () => Promise<void>;
};

type Body = { schoolNumber?: unknown; turnstileToken?: unknown } | null;

async function readBody(request: Request): Promise<Body> {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === "object" && body !== null ? (body as Body) : null;
}

// Whether the typed number is the member's own, or "unread" when their profile cannot be read just now.
async function matchesOwnNumber(client: MemberClient, userId: string, typed: unknown): Promise<boolean | "unread"> {
  if (typeof typed !== "string") return false;
  const own = await ownSchoolNumber(client, userId).catch(() => "unread" as const);
  if (own === "unread") return own;
  return own != null && typed.trim() === own;
}

// The answer once the account is gone: the browser forgets the member's cookies and the photographs it kept.
function deleted(): Response {
  const response = json({ ok: true });
  response.headers.set("Clear-Site-Data", '"cache", "cookies"');
  return response;
}

/**
 * Deletes the signed-in member's own account, in an order that never leaves a half-deleted member behind:
 * the session, the server's service role, Turnstile and the typed school number are checked first; the database's
 * preview must say this is not the last admin; then every file of every photograph they posted goes from storage, with
 * keys built from the ids their own session lists; only then is the sign-in user deleted, which the database cascades;
 * and last the session ends. If storage fails, nothing else happens and the member is told. Nothing in the request
 * except the typed number and the Turnstile token is read, so no one can name another member or another file.
 */
export async function deleteAccount(request: Request, world: AccountDeletionWorld): Promise<Response> {
  const session = await world.session();
  if ("error" in session) return session.error;
  if (!world.deleteUser) return json({ error: apiErrors.serviceRole }, 503);
  const body = await readBody(request);
  if (!(await world.human(body?.turnstileToken))) return json({ error: apiErrors.accountCheckFailed }, 403);
  const { client, userId } = session;
  const matches = await matchesOwnNumber(client, userId, body?.schoolNumber);
  if (matches === "unread") return json({ error: apiErrors.accountUnchanged }, 503);
  if (!matches) return json({ error: apiErrors.wrongSchoolNumber }, 400);

  const preview = await fetchDeletionPreview(client);
  if (!preview) return json({ error: apiErrors.accountUnchanged }, 503);
  if (preview.lastAdmin) return json({ error: apiErrors.lastAdmin }, 409);

  const ids = await ownPhotoIds(client, userId).catch(() => null);
  if (!ids) return json({ error: apiErrors.accountUnchanged }, 503);
  const keys = ids.flatMap(photoFileKeys);
  if (keys.length > 0) {
    const stored = await world.removeFiles(keys).then(
      () => true,
      () => false,
    );
    if (!stored) return json({ error: apiErrors.storageKept }, 502);
  }

  const { error } = await world.deleteUser(userId).catch((thrown: unknown) => ({ error: thrown ?? true }));
  if (error) {
    // Kept for a refusal that does carry the database's code; the preview above already turns the last admin away.
    const lastAdmin = isLastAdminRefusal(error);
    return json({ error: lastAdmin ? apiErrors.lastAdmin : apiErrors.accountNotDeleted }, lastAdmin ? 409 : 502);
  }
  await world.endSession().catch(() => undefined);
  return deleted();
}
