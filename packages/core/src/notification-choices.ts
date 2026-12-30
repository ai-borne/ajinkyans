import { z } from "zod";
import type { CoreClient } from "./queries";

/** What a member wants to be told outside the bell. Each kind has a switch of its own, and another one goes beside it. */
export const notificationChoicesSchema = z.strictObject({ tagEmail: z.boolean() });
export type NotificationChoices = z.infer<typeof notificationChoicesSchema>;

export type ChoicesResult = { ok: true; choices: NotificationChoices } | { ok: false; code?: string };
type Client = Pick<CoreClient, "rpc">;

/** The signed-in member's own. The database says what holds for somebody who never chose. */
export async function readNotificationChoices(client: Client): Promise<ChoicesResult> {
  const { data, error } = await client.rpc("my_notification_choices");
  const parsed = notificationChoicesSchema.safeParse({ tagEmail: data?.[0]?.tag_email });
  return !error && parsed.success ? { ok: true, choices: parsed.data } : { ok: false, code: error?.code };
}

/** Whose they are, the database takes from the session. */
export async function saveNotificationChoices(client: Client, choices: NotificationChoices): Promise<ChoicesResult> {
  const { error } = await client.rpc("choose_notifications", { p_tag_email: choices.tagEmail });
  return error ? { ok: false, code: error.code } : { ok: true, choices };
}
