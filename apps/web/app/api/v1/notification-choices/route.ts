import { notificationChoicesSchema, readNotificationChoices, saveNotificationChoices, type ChoicesResult } from "@ajinkyans/core";
import { apiErrors } from "@/content/api";
import { reportServerError } from "@/lib/diagnostics-server";
import { authedClient, json } from "@/lib/http";
import { smallJson } from "@/lib/limited-body";

function answer(result: ChoicesResult, step: "ask" | "save", failed: string) {
  if (result.ok) return json(result.choices);
  reportServerError({ area: "server", step, code: result.code });
  return json({ error: failed }, 503);
}

// What a member wants to be told outside the bell. The database takes whose it is from the session, so nobody can ask for another's.
export async function GET(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  return answer(await readNotificationChoices(auth.client), "ask", apiErrors.choiceNotRead);
}

export async function PUT(request: Request) {
  const auth = await authedClient(request);
  if ("error" in auth) return auth.error;
  const choices = notificationChoicesSchema.safeParse(await smallJson(request));
  if (!choices.success) return json({ error: apiErrors.choiceNotSaved }, 400);
  return answer(await saveNotificationChoices(auth.client, choices.data), "save", apiErrors.choiceNotSaved);
}
