import { deleteAccountSchema, fetchDeletionPreview, isLastAdminRefusal } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { ownPhotoIds, ownSchoolNumber, type MemberClient } from "./account-member";
import { APPLE_FIRST } from "./account-delete-request";
import { doneDigest, readProgress, signProgress, type Progress } from "./account-delete-progress";
import { readJson } from "./limited-body";
import { PHOTOS_PER_ROUND, photoFileKeys } from "./r2";
import { json } from "./responses";

export { PHOTOS_PER_ROUND };

// The pieces the delete route joins: the member's own session, whether Apple's sign-in is off, Turnstile, storage, the sign-in service's admin delete
// (null when the server has no service role), the end of the session, the server-only secret progress tokens are
// signed with, and the clock. The route hands in the real ones.
export type AccountDeletionWorld = {
  session: () => Promise<{ client: MemberClient; userId: string; appleSubject: string | null } | { error: Response }>;
  // Whether Apple's sign-in was switched off for this member just now (lib/apple-off.ts).
  appleOff: (userId: string) => Promise<boolean>;
  human: (token: unknown) => Promise<boolean>;
  removeFiles: (keys: string[]) => Promise<void>;
  deleteUser: ((userId: string) => Promise<{ error: unknown }>) | null;
  endSession: () => Promise<unknown>;
  secret: string;
  now: () => number;
};

// One request may make about 50 subrequests on the Workers Free plan (10,000 on Paid). The bucket deletes up to
// R2_DELETE_BATCH keys in one call, so a round is as many photographs as one call holds, each with photoFileKeys' files:
// one storage subrequest, or R2_ATTEMPTS if it has to be tried again. The rest of the limit is kept for the other calls: the
// session, Turnstile, the profile, the preview, the mark that they are leaving, the pages of ids, the admin delete, the sign-out.
export const FREE_PLAN_SUBREQUESTS = 50;
export const OTHER_SUBREQUESTS = 10;

// Whether the typed number is the member's own, or "unread" when their profile cannot be read just now.
async function matchesOwnNumber(client: MemberClient, userId: string, typed: string): Promise<boolean | "unread"> {
  const own = await ownSchoolNumber(client, userId).catch(() => "unread" as const);
  if (own === "unread") return own;
  return own != null && typed.trim() === own;
}

// The answer once the account is gone: the browser forgets the member's cookies. Never the cache as well (lib/signed-out-response.ts).
function deleted(): Response {
  const response = json({ ok: true });
  response.headers.set("Clear-Site-Data", '"cookies"');
  return response;
}

// Where this round starts: after the last round's cursor, unless a photograph has appeared behind it since (the ids up
// to the cursor no longer match the digest the last round signed), when it starts again from the first. Deleting a
// file that is already gone is harmless, so starting again is always safe.
async function startOf(ids: string[], progress: Progress | null): Promise<number> {
  if (!progress) return 0;
  const start = ids.findIndex((id) => id > progress.after);
  const end = start === -1 ? ids.length : start;
  return (await doneDigest(ids.slice(0, end))) === progress.done ? end : 0;
}

/**
 * Deletes the signed-in member's own account, in rounds that each fit one Workers Free plan request, in an order that
 * never deletes the member while a file of theirs is left. Every round checks the session, the server's settings, the typed
 * school number and the database's preview (not the last admin). The first round must pass Turnstile; a later one must
 * carry the token the previous round signed for this member instead. A member with Apple connected must have had that switched off
 * before the first round. Each round deletes every file of up to
 * PHOTOS_PER_ROUND photographs, with keys built from own_photo_ids(), and, while any are left, answers 202 with the next
 * token and how many are left. The round that finds none left deletes the sign-in user, which the database cascades,
 * and ends the session. If storage fails, nothing else happens and the member is told the account was kept. Nothing in
 * the request but the typed number and a token is read, so no one can name another member or another file.
 */
export async function deleteAccount(request: Request, world: AccountDeletionWorld): Promise<Response> {
  const session = await world.session();
  if ("error" in session) return session.error;
  if (!world.deleteUser || !world.secret) return json({ error: apiErrors.serviceRole }, 503);
  const asked = await readJson(request, deleteAccountSchema);
  if (!asked.ok) return json({ error: apiErrors.accountCheckFailed }, asked.status);
  const body = asked.data;
  const { client, userId } = session;
  const later = body.progress !== undefined;
  const progress = later ? await readProgress(world.secret, userId, body.progress, world.now()) : null;
  const passed = later ? progress !== null : await world.human(body.turnstileToken);
  if (!passed) return json({ error: apiErrors.accountCheckFailed }, 403);
  const unchanged = () => json({ error: later ? apiErrors.deletionStopped : apiErrors.accountUnchanged }, 503);

  // Apple's sign-in first, before anything is deleted. A member who can no longer use that Apple account may say so and still leave.
  const appleOn = !later && session.appleSubject !== null && body.withoutApple !== true && !(await world.appleOff(userId));
  if (appleOn) return json({ error: apiErrors.appleFirst, needs: APPLE_FIRST }, 409);

  const matches = await matchesOwnNumber(client, userId, body.schoolNumber);
  if (matches === "unread") return unchanged();
  if (!matches) return json({ error: apiErrors.wrongSchoolNumber }, 400);

  const preview = await fetchDeletionPreview(client);
  if (!preview) return unchanged();
  if (preview.lastAdmin) return json({ error: apiErrors.lastAdmin }, 409);

  // From here on the database takes no new photograph for this account, so none can be stored behind the list that follows.
  if ((await client.rpc("start_leaving")).error) return unchanged();

  // Sorted here too, so the cursor compares the way the list is ordered whatever order the pages came in.
  const ids = await ownPhotoIds(client).then((list) => list.sort(), () => null);
  if (!ids) return unchanged();
  const start = await startOf(ids, progress);
  const round = ids.slice(start, start + PHOTOS_PER_ROUND);
  if (round.length > 0) {
    const stored = await world.removeFiles(round.flatMap(photoFileKeys)).then(
      () => true,
      () => false,
    );
    if (!stored) return json({ error: apiErrors.storageKept }, 502);
  }
  const doneTo = start + round.length;
  if (doneTo < ids.length) {
    const next = { after: ids[doneTo - 1]!, done: await doneDigest(ids.slice(0, doneTo)) };
    return json({ progress: await signProgress(world.secret, userId, next, world.now()), remaining: ids.length - doneTo }, 202);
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
