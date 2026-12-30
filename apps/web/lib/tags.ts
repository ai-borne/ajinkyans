import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@ajinkyans/core";
import { tagEmailCopy, tagEmailSender } from "@/content/tag-email";
import { reportServerError } from "./diagnostics-server";
import type { CloudflareEnv } from "./env";
import { settingsHref } from "./settings-sections";

type Claimed = Database["public"]["Functions"]["claim_tag_emails"]["Returns"][number];
export type TagEmailClient = Pick<SupabaseClient<Database>, "rpc">;
// The photograph whose tag emails may be due, and the site they link to.
export type TagEmailJob = { photoId: string; site: string };

const report = (code?: string) => reportServerError({ area: "tags", step: "email", code });

// Works only through the server-only client (see tag-email-service.ts). The database decides which emails go: it knows the limits, the
// blocks, each member's choice and whether the photograph may be seen. What it hands over is marked and counted already, so this sends
// exactly that, once. Without its answer nothing is sent, and a fault here never undoes the photograph or the tag.
export async function deliverTagEmails(client: TagEmailClient | null, env: CloudflareEnv, { photoId, site }: TagEmailJob): Promise<void> {
  if (!client || !env.RESEND_API_KEY || !env.RESEND_FROM) return;
  try {
    const { data: claimed, error } = await client.rpc("claim_tag_emails", { p_photo_id: photoId });
    if (error) return report(error.code);
    if (!claimed || claimed.length === 0 || (await sendTagEmails(env, claimed, { photoId, site }))) return;
    report();
    await client.rpc("tag_emails_failed", { p_ids: claimed.map(({ notification_id }) => notification_id) });
  } catch {
    report();
  }
}

// Email apps turn anything like "a.com" into a link, and anybody may call themselves that, so a dot inside a name gets a space.
const nameForEmail = (name: string) => name.replace(/\.(?=\S)/g, ". ");

// One request carries every email, each to one member, so a photograph with every tag used stays within a Worker's
// subrequest limit. The service takes the whole request or refuses it, so they are all sent or all failed.
async function sendTagEmails(env: CloudflareEnv, claimed: Claimed[], { photoId, site }: TagEmailJob): Promise<boolean> {
  const links = { photo: `${site}/photo/${photoId}`, stop: `${site}${settingsHref("emails")}` };
  try {
    const response = await fetch(tagEmailSender.endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(
        claimed.map(({ to_email, tagger_name }) => ({
          from: env.RESEND_FROM,
          to: to_email,
          subject: tagEmailCopy.subject(nameForEmail(tagger_name)),
          text: tagEmailCopy.text(nameForEmail(tagger_name), links),
        })),
      ),
      signal: AbortSignal.timeout(tagEmailSender.timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}
