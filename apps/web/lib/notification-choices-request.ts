import { notificationChoicesSchema, type NotificationChoices } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { memberFetch } from "./member-fetch";

/** The server's one address for what a member wants to be told outside the bell: read, or saved. */
export const NOTIFICATION_CHOICES_PATH = "/api/v1/notification-choices";

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

/** An answer that is no choice is a failure, never a guess. */
async function ask(fetcher: Fetch, failed: string, init: RequestInit = {}): Promise<NotificationChoices> {
  try {
    const response = await fetcher(NOTIFICATION_CHOICES_PATH, { credentials: "include", ...init });
    if (response.ok) return notificationChoicesSchema.parse(await response.json());
  } catch {
    // Said below, in the content file's words.
  }
  throw new Error(failed);
}

export const readChoices = (fetcher: Fetch = memberFetch) => ask(fetcher, copy.settings.emails.loadFailed);

export const saveChoices = (choices: NotificationChoices, fetcher: Fetch = memberFetch) =>
  ask(fetcher, copy.settings.emails.saveFailed, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(choices) });
